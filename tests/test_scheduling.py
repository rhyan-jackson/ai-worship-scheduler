from __future__ import annotations

from datetime import date

from sqlalchemy import select

from src.db.models import (
    Assignment,
    Event,
    Member,
    Period,
    Publication,
    Role,
    Template,
    TemplateRule,
)
from src.db.session import session_scope
from src.services.common import now_utc
from src.services.periods import build_demands, sync_assignments
from src.services.scheduling import solve_period


def test_seed_solves_the_current_period(seeded):
    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Dezembro 2026"))
        outcome = solve_period(session, period.id, time_limit=15)
        assert outcome.status in {"optimal", "feasible"}
        demands = build_demands(session, period.id)
        assignments = sync_assignments(session, period.id, demands)
        for slot in demands.slots:
            if slot.mandatory:
                row = assignments[(slot.event_id, slot.role_id, slot.slot_index)]
                assert row.member_id is not None, (slot.date, slot.role_name, slot.slot_index)


def test_solver_respects_pins(seeded):
    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Dezembro 2026"))
        first = solve_period(session, period.id, time_limit=15)
        assert first.status in {"optimal", "feasible"}
        demands = build_demands(session, period.id)
        assignments = sync_assignments(session, period.id, demands)
        row = next(
            assignments[(slot.event_id, slot.role_id, slot.slot_index)]
            for slot in demands.slots
            if slot.mandatory
            and assignments[(slot.event_id, slot.role_id, slot.slot_index)].member_id
        )
        pinned_member = row.member_id
        row.pinned = True
        row.source = "manual"
        session.flush()
        outcome = solve_period(session, period.id, time_limit=15)
        assert outcome.status in {"optimal", "feasible"}
        session.refresh(row)
        assert row.member_id == pinned_member
        assert row.pinned is True


def _minimal_period(session, label: str, day: date, role: Role, template: Template) -> Period:
    period = Period(
        label=label,
        start_date=day,
        end_date=day,
        status="draft",
        full_participation=False,
        limit_days=30,
        continuity_weight="high",
    )
    session.add(period)
    session.flush()
    session.add(Event(period_id=period.id, date=day, template_id=template.id))
    session.flush()
    return period


def _setup_two_members(session):
    role = Role(name="Sonoplastia")
    session.add(role)
    session.flush()
    template = Template(name="Culto")
    session.add(template)
    session.flush()
    session.add(TemplateRule(template_id=template.id, role_id=role.id, min_qty=1, max_qty=1))
    ana = Member(name="Ana", name_key="ana", color="#AAEEDD", max_shifts=4, active=True)
    bruno = Member(name="Bruno", name_key="bruno", color="#DDAACC", max_shifts=4, active=True)
    session.add_all([ana, bruno])
    session.flush()
    ana.roles = [role]
    bruno.roles = [role]
    session.flush()
    return role, template, ana, bruno


def test_continuity_prefers_another_member_at_the_boundary(app_env):
    with session_scope() as session:
        role, template, ana, bruno = _setup_two_members(session)
        previous = _minimal_period(session, "A", date(2026, 1, 4), role, template)
        session.add(
            Assignment(
                event_id=previous.events[0].id,
                role_id=role.id,
                slot_index=1,
                member_id=ana.id,
                source="solver",
            )
        )
        previous.status = "published"
        previous.published_at = now_utc()
        session.add(
            Publication(
                period_id=previous.id,
                published_at=now_utc(),
                updated_at=now_utc(),
            )
        )
        session.flush()
        current = _minimal_period(session, "B", date(2026, 1, 7), role, template)
        outcome = solve_period(session, current.id, time_limit=10)
        assert outcome.status in {"optimal", "feasible"}
        assignment = session.scalar(
            select(Assignment).where(Assignment.event_id == current.events[0].id)
        )
        assert assignment.member_id == bruno.id


def test_continuity_does_not_block_the_only_eligible_member(app_env):
    with session_scope() as session:
        role, template, ana, _bruno = _setup_two_members(session)
        # Bruno loses the role, so Ana is the only eligible member.
        bruno = session.scalar(select(Member).where(Member.name == "Bruno"))
        bruno.roles = []
        previous = _minimal_period(session, "A", date(2026, 1, 4), role, template)
        session.add(
            Assignment(
                event_id=previous.events[0].id,
                role_id=role.id,
                slot_index=1,
                member_id=ana.id,
                source="solver",
            )
        )
        previous.status = "published"
        previous.published_at = now_utc()
        session.add(
            Publication(period_id=previous.id, published_at=now_utc(), updated_at=now_utc())
        )
        session.flush()
        current = _minimal_period(session, "B", date(2026, 1, 7), role, template)
        outcome = solve_period(session, current.id, time_limit=10)
        assert outcome.status in {"optimal", "feasible"}
        assignment = session.scalar(
            select(Assignment).where(Assignment.event_id == current.events[0].id)
        )
        assert assignment.member_id == ana.id


def test_missing_eligible_member_is_explained(app_env):
    with session_scope() as session:
        role, template, ana, _bruno = _setup_two_members(session)
        ana.roles = []
        bruno = session.scalar(select(Member).where(Member.name == "Bruno"))
        bruno.roles = []
        period = _minimal_period(session, "Sem gente", date(2026, 1, 7), role, template)
        outcome = solve_period(session, period.id, time_limit=5)
        assert outcome.status == "infeasible"
        assert any(item.code == "no_eligible_member" for item in outcome.diagnostics)
