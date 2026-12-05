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


def _drop_open_period(session) -> None:
    open_period = session.scalar(select(Period).where(Period.status != "published"))
    if open_period:
        session.delete(open_period)
        session.flush()


def _delete_open_period(client) -> None:
    for period in client.get("/api/bootstrap").json()["periods"]:
        if period["status"] != "published":
            assert client.delete(f"/api/periods/{period['id']}").status_code == 204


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
        _drop_open_period(session)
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
    _delete_open_period(client)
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
        _drop_open_period(session)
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


def test_partial_patch_keeps_existing_extras(client, seeded):
    _delete_open_period(client)
    templates = client.get("/api/bootstrap").json()["templates"]
    created = client.post(
        "/api/periods",
        json={"label": "Março", "start_date": "2027-03-01", "end_date": "2027-03-31"},
    ).json()
    first = client.patch(
        f"/api/periods/{created['id']}",
        json={
            "recurrence": {"6": templates[0]["id"]},
            "extras": [{"date": "2027-03-24", "template_id": None, "name": "Vigília"}],
        },
    )
    assert first.status_code == 200, first.text

    partial = client.patch(
        f"/api/periods/{created['id']}",
        json={"recurrence": {"6": templates[0]["id"], "2": templates[1]["id"]}},
    )
    assert partial.status_code == 200, partial.text
    detail = client.get(f"/api/periods/{created['id']}").json()
    assert "2027-03-24" in [event["date"] for event in detail["events"]]


def test_extra_with_unknown_template_returns_400_not_500(client):
    created = client.post(
        "/api/periods",
        json={"label": "Abril", "start_date": "2027-04-01", "end_date": "2027-04-30"},
    ).json()
    response = client.patch(
        f"/api/periods/{created['id']}",
        json={
            "recurrence": {},
            "extras": [{"date": "2027-04-04", "template_id": 9999, "name": None}],
        },
    )
    assert response.status_code == 400, response.text
    assert "Modelo inválido" in response.json()["detail"]


def test_patch_event_without_fields_returns_400(client, seeded):
    schedule = client.get("/api/periods/2/schedule").json()
    event_id = schedule["events"][0]["id"]
    response = client.patch(f"/api/events/{event_id}", json={})
    assert response.status_code == 400, response.text


def test_kept_event_is_returned_by_detail(seeded):
    from src.db.models import Assignment

    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Dezembro 2026"))
        event = session.scalar(
            select(Event).where(Event.period_id == period.id, Event.date == date(2026, 12, 9))
        )
        assert event is not None
        demands = build_demands(session, period.id)
        sync_assignments(session, period.id, demands)
        assignment = session.scalar(
            select(Assignment).where(Assignment.event_id == event.id, Assignment.id.is_not(None))
        )
        assert assignment is not None
        assignment.pinned = True
        session.flush()
        apply_draft(
            session,
            period.id,
            label=period.label,
            start_date=period.start_date,
            end_date=period.end_date,
            full_participation=True,
            continuity_weight="medium",
            recurrence={6: _template_id(session)},
            extras=[],
        )
        kept = session.scalar(
            select(Event).where(Event.period_id == period.id, Event.date == date(2026, 12, 9))
        )
        assert kept is not None and kept.origin == "kept"
        detail = period_detail(session, period.id)
    assert "2026-12-09" in [event["date"] for event in detail["events"]]


def test_free_named_date_accepts_custom_slots(seeded):
    from src.db.models import Role
    from src.services.periods import set_custom_demand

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
            recurrence={2: _template_id(session)},
            extras=[{"date": date(2026, 12, 24), "template_id": None, "name": "Vigília"}],
        )
        event = session.scalar(
            select(Event).where(Event.period_id == period.id, Event.date == date(2026, 12, 24))
        )
        assert event is not None and event.template_id is None
        role = session.scalar(select(Role).order_by(Role.id))
        set_custom_demand(session, event.id, role.id, min_qty=1, max_qty=2)
        detail = period_detail(session, period.id)
    target = next(item for item in detail["events"] if item["date"] == "2026-12-24")
    assert len(target["slots"]) == 2
    assert target["slots"][0]["mandatory"] is True


def test_switching_to_a_smaller_template_blocks_filled_slots(seeded):
    from src.db.models import Assignment, Template, TemplateRule
    from src.services.periods import update_event

    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Dezembro 2026"))
        event = session.scalar(
            select(Event).where(Event.period_id == period.id).order_by(Event.date)
        )
        seed_rule = session.scalar(
            select(TemplateRule).where(TemplateRule.max_qty >= 2)
        )
        assert seed_rule is not None
        role = seed_rule.role
        large = Template(name="Grande")
        small = Template(name="Enxuto")
        session.add_all([large, small])
        session.flush()
        session.add_all(
            [
                TemplateRule(template_id=large.id, role_id=role.id, min_qty=1, max_qty=2),
                TemplateRule(template_id=small.id, role_id=role.id, min_qty=1, max_qty=1),
            ]
        )
        session.flush()
        event.template_id = large.id
        session.flush()
        session.expire(event, ["template"])
        demands = build_demands(session, period.id)
        sync_assignments(session, period.id, demands)
        second = session.scalar(
            select(Assignment).where(
                Assignment.event_id == event.id,
                Assignment.role_id == role.id,
                Assignment.slot_index == 2,
            )
        )
        assert second is not None
        second.member_id = session.scalar(select(Assignment).where(Assignment.member_id.is_not(None))).member_id
        session.flush()
        with pytest.raises(ValueError, match="Reduzir"):
            update_event(session, event.id, template_id=small.id)


def test_only_one_period_can_be_in_preparation(seeded):
    with session_scope() as session:
        with pytest.raises(ValueError, match="preparação"):
            create_period(
                session,
                label="Outro",
                start_date=date(2027, 5, 1),
                end_date=date(2027, 5, 31),
            )
