from __future__ import annotations

from datetime import date, timedelta

import pytest
from sqlalchemy import select

from src.db.models import Event, Period, Template
from src.db.session import session_scope
from src.services.periods import (
    apply_draft,
    build_demands,
    create_period,
    get_period,
    period_detail,
    sync_assignments,
)
from src.services.scheduling import save_manual_assignment


def _template_id(session) -> int:
    return session.scalar(select(Template.id).order_by(Template.id))


def test_apply_draft_materialises_the_recurrence(seeded):
    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Dezembro 2026"))
        apply_draft(
            session,
            period.id,
            label="Dezembro 2026",
            start_date=period.start_date,
            end_date=period.end_date,
            full_participation=True,
            continuity_weight="medium",
            recurrence={2: _template_id(session)},
            extras=[],
        )
        events = session.scalars(select(Event).where(Event.period_id == period.id)).all()
        assert events
        assert all(event.date.weekday() == 2 for event in events)
        assert all(event.origin == "recurrence" for event in events)
        assert period.recurrence == '{"2": 1}'


def test_apply_draft_removes_untouched_dates_but_keeps_pinned(seeded):
    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Dezembro 2026"))
        apply_draft(
            session,
            period.id,
            label=period.label,
            start_date=period.start_date,
            end_date=period.end_date,
            full_participation=True,
            continuity_weight="medium",
            recurrence={2: _template_id(session), 4: _template_id(session)},
            extras=[],
        )
        demands = build_demands(session, period.id)
        assignments = sync_assignments(session, period.id, demands)
        pinned_slot = next(
            slot
            for slot in demands.slots
            if slot.mandatory and slot.date.weekday() == 4
        )
        assignments[
            (pinned_slot.event_id, pinned_slot.role_id, pinned_slot.slot_index)
        ].pinned = True
        session.flush()
        keep_day = pinned_slot.date

        apply_draft(
            session,
            period.id,
            label=period.label,
            start_date=period.start_date,
            end_date=period.end_date,
            full_participation=True,
            continuity_weight="medium",
            recurrence={2: _template_id(session)},
            extras=[],
        )
        dates = {event.date for event in period.events}
        assert keep_day in dates
        assert all(day.weekday() == 2 or day == keep_day for day in dates)
        kept = session.scalar(
            select(Event).where(Event.period_id == period.id, Event.date == keep_day)
        )
        assert kept.origin == "kept"


def test_apply_draft_rejects_extra_outside_the_period(seeded):
    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Dezembro 2026"))
        with pytest.raises(ValueError):
            apply_draft(
                session,
                period.id,
                label=period.label,
                start_date=period.start_date,
                end_date=period.end_date,
                full_participation=True,
                continuity_weight="medium",
                recurrence={},
                extras=[
                    {
                        "date": period.end_date + timedelta(days=1),
                        "template_id": None,
                        "name": "Fora",
                    }
                ],
            )


def test_avulso_without_template_uses_custom_demands(seeded):
    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Dezembro 2026"))
        apply_draft(
            session,
            period.id,
            label=period.label,
            start_date=period.start_date,
            end_date=period.end_date,
            full_participation=True,
            continuity_weight="medium",
            recurrence={},
            extras=[
                {
                    "date": period.start_date + timedelta(days=3),
                    "template_id": None,
                    "name": "Vigília",
                }
            ],
        )
        event = session.scalar(select(Event).where(Event.period_id == period.id))
        assert event.template is None
        assert event.name == "Vigília"
        assert event.origin == "extra"
        detail = period_detail(session, period.id)
        assert detail["events"][0]["template"] is None
        assert detail["events"][0]["name"] == "Vigília"


def test_manual_swap_respects_the_30_day_window(seeded):
    with session_scope() as session:
        template_id = _template_id(session)
        period = create_period(
            session,
            label="Janela",
            start_date=date(2027, 6, 1),
            end_date=date(2027, 12, 31),
        )
        apply_draft(
            session,
            period.id,
            label="Janela",
            start_date=date(2027, 6, 1),
            end_date=date(2027, 12, 31),
            full_participation=False,
            continuity_weight="low",
            recurrence={},
            extras=[
                {"date": date(2027, 6, 5), "template_id": template_id, "name": None},
                {"date": date(2027, 6, 15), "template_id": template_id, "name": None},
                {"date": date(2027, 6, 25), "template_id": template_id, "name": None},
                {"date": date(2027, 8, 1), "template_id": template_id, "name": None},
            ],
        )
        demands = build_demands(session, period.id)
        assignments = sync_assignments(session, period.id, demands)
        roles = {slot.role_id for slot in demands.slots}
        member = next(
            member
            for member in period_members(session)
            if member.roles and {role.id for role in member.roles} & roles
        )
        member.max_shifts = 2
        session.flush()

        def slot_on(day: date):
            role_id = next(
                role.id for role in member.roles if role.id in roles
            )
            slot = next(
                slot
                for slot in demands.slots
                if slot.date == day and slot.role_id == role_id
            )
            return assignments[(slot.event_id, slot.role_id, slot.slot_index)]

        for day in (date(2027, 6, 5), date(2027, 6, 15)):
            save_manual_assignment(session, slot_on(day).id, member_id=member.id)
            session.flush()
        with pytest.raises(ValueError, match="30 dias"):
            save_manual_assignment(session, slot_on(date(2027, 6, 25)).id, member_id=member.id)
        third = slot_on(date(2027, 8, 1))
        save_manual_assignment(session, third.id, member_id=member.id)
        session.flush()
        assert third.member_id == member.id


def test_patch_period_with_recurrence_and_extras(client, seeded):
    created = client.post(
        "/api/periods",
        json={"label": "Dezembro", "start_date": "2026-12-02", "end_date": "2026-12-30"},
    ).json()
    period_id = created["id"]
    templates = client.get("/api/bootstrap").json()["templates"]
    response = client.patch(
        f"/api/periods/{period_id}",
        json={
            "label": "Dezembro",
            "start_date": "2026-12-02",
            "end_date": "2026-12-30",
            "recurrence": {"2": templates[0]["id"]},
            "extras": [{"date": "2026-12-24", "template_id": None, "name": "Vigília"}],
        },
    )
    assert response.status_code == 200, response.text
    detail = client.get(f"/api/periods/{period_id}").json()
    dates = [event["date"] for event in detail["events"]]
    assert "2026-12-24" in dates
    extra = next(event for event in detail["events"] if event["date"] == "2026-12-24")
    assert extra["origin"] == "extra"
    assert extra["name"] == "Vigília"
    assert detail["period"]["recurrence"] == {"2": templates[0]["id"]}


def test_period_update_with_dates_is_not_a_500(client):
    created = client.post(
        "/api/periods",
        json={"label": "Janeiro", "start_date": "2027-01-01", "end_date": "2027-01-31"},
    ).json()
    response = client.patch(
        f"/api/periods/{created['id']}",
        json={"label": "Janeiro 2027", "start_date": "2027-01-02", "end_date": "2027-01-31"},
    )
    assert response.status_code == 200, response.text
    with session_scope() as session:
        period = get_period(session, created["id"])
        assert period.limit_days == 30


def test_create_period_forces_the_fixed_window(seeded):
    with session_scope() as session:
        period = create_period(
            session,
            label="Fevereiro",
            start_date=date(2027, 2, 1),
            end_date=date(2027, 2, 28),
            limit_days=7,
        )
        assert period.limit_days == 30


def period_members(session):
    from src.db.models import Member

    return session.scalars(select(Member)).all()
