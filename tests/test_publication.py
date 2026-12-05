from __future__ import annotations

import pytest
from sqlalchemy import select

from src.db.models import Assignment, Period, Publication
from src.db.session import session_scope
from src.services.csv_io import export_publication, import_publication
from src.services.periods import period_detail, publish, unpublish


def test_publish_requires_mandatory_slots(app_env):
    from src.db.models import Event, Role, Template, TemplateRule
    from src.services.periods import create_period

    with session_scope() as session:
        role = Role(name="Vocal")
        template = Template(name="Domingo")
        session.add_all([role, template])
        session.flush()
        session.add(TemplateRule(template_id=template.id, role_id=role.id, min_qty=1, max_qty=1))
        period = create_period(
            session,
            label="Teste",
            start_date=__import__("datetime").date(2026, 5, 3),
            end_date=__import__("datetime").date(2026, 5, 3),
        )
        session.add(Event(period_id=period.id, date=period.start_date, template_id=template.id))
        session.flush()
        with pytest.raises(ValueError, match="vaga"):
            publish(session, period.id)


def test_publish_and_unpublish_keep_the_schedule(seeded):
    with session_scope() as session:
        open_period = session.scalar(select(Period).where(Period.status != "published"))
        if open_period:
            session.delete(open_period)
            session.flush()
        period = session.scalar(select(Period).where(Period.label == "Novembro 2026"))
        filled_before = sum(
            1 for row in session.scalars(select(Assignment)) if row.member_id is not None
        )
        assert filled_before > 0
        unpublish(session, period.id)
        assert period.status == "draft"
        assert period.publication is None
        filled_after = sum(
            1 for row in session.scalars(select(Assignment)) if row.member_id is not None
        )
        assert filled_after == filled_before
        publish(session, period.id, notes="De novo")
        assert period.status == "published"
        assert session.scalar(select(Publication)) is not None


def test_publication_csv_roundtrip_preserves_assignments(seeded):
    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Novembro 2026"))
        _filename, content = export_publication(session, period.id)
        original = {
            (row.event.date.isoformat(), row.role.name, row.slot_index): (
                row.member.name if row.member else None
            )
            for row in session.scalars(select(Assignment))
            if row.event.period_id == period.id
        }
    from src.seed import _clear

    with session_scope() as session:
        _clear(session)
        session.flush()
        report = import_publication(session, content)
        assert report["created"]["assignments"] > 0
        period = session.scalar(select(Period))
        period_detail(session, period.id)
        imported = {
            (row.event.date.isoformat(), row.role.name, row.slot_index): (
                row.member.name if row.member else None
            )
            for row in session.scalars(select(Assignment))
        }
        assert imported == original


def test_publish_window_is_rolling_not_period_total(app_env):
    from datetime import date, timedelta

    from src.db.models import Event, Member, Role, Template
    from src.services.periods import _publish_violations, create_period

    with session_scope() as session:
        role = Role(name="Vocal")
        template = Template(name="Culto")
        member = Member(name="Ana", name_key="ana", color="#cccccc", max_shifts=4, active=True)
        session.add_all([role, template, member])
        session.flush()
        member.roles = [role]
        period = create_period(
            session,
            label="Semestre",
            start_date=date(2026, 1, 1),
            end_date=date(2026, 6, 30),
        )
        first = date(2026, 1, 4)
        for index in range(6):
            event = Event(
                period_id=period.id,
                date=first + timedelta(days=21 * index),
                template_id=template.id,
            )
            session.add(event)
            session.flush()
            session.add(
                Assignment(event_id=event.id, role_id=role.id, slot_index=1, member_id=member.id)
            )
        session.flush()
        assert _publish_violations(session, period) == []

        for offset in (2, 6, 8):
            event = Event(
                period_id=period.id, date=first + timedelta(days=offset), template_id=template.id
            )
            session.add(event)
            session.flush()
            session.add(
                Assignment(event_id=event.id, role_id=role.id, slot_index=1, member_id=member.id)
            )
        session.flush()
        session.expire(period, ["events"])
        violations = _publish_violations(session, period)
    assert any("30 dias" in item for item in violations)


def test_publication_csv_keeps_free_names_and_origin(seeded):
    with session_scope() as session:
        from src.db.models import Event

        period = session.scalar(select(Period).where(Period.label == "Novembro 2026"))
        event = session.scalar(
            select(Event).where(Event.period_id == period.id).order_by(Event.date)
        )
        event.name = "Vigília"
        event.origin = "extra"
        event.template_id = None
        session.flush()
        _filename, content = export_publication(session, period.id)
    text = content.decode("utf-8-sig")
    assert "event_name" in text.splitlines()[0]
    assert "Vigília" in text
    assert "extra" in text


def test_unknown_role_in_demand_returns_400(client, seeded):
    schedule = client.get("/api/periods/2/schedule").json()
    event_id = schedule["events"][0]["id"]
    response = client.put(
        f"/api/events/{event_id}/demands",
        json={"role_id": 9999, "min_qty": 0, "max_qty": 1, "note": None},
    )
    assert response.status_code == 400, response.text
    assert "Papel" in response.json()["detail"]


def test_publish_rejects_a_period_without_dates(app_env):
    from datetime import date

    from src.services.periods import create_period

    with session_scope() as session:
        period = create_period(
            session,
            label="Vazio",
            start_date=date(2027, 1, 1),
            end_date=date(2027, 1, 31),
        )
        with pytest.raises(ValueError, match="datas"):
            publish(session, period.id)


def test_manual_edit_marks_the_publication_as_updated(seeded):
    from src.services.scheduling import save_manual_assignment

    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Novembro 2026"))
        publication = period.publication
        before = publication.updated_at
        assignment = session.scalars(
            select(Assignment).where(Assignment.member_id.is_not(None))
        ).first()
        member_id = assignment.member_id
        session.flush()
        save_manual_assignment(session, assignment.id, member_id=member_id, pinned=True)
        session.flush()
        session.refresh(publication)
        assert publication.updated_at >= before


def test_old_history_outside_the_window_does_not_block_publish(app_env):
    from datetime import date

    from src.db.models import Assignment, Event, Member, Period, Role, Template
    from src.services.periods import _publish_violations, create_period

    with session_scope() as session:
        role = Role(name="Vocal")
        template = Template(name="Culto")
        member = Member(name="Ana", name_key="ana", color="#cccccc", max_shifts=4, active=True)
        session.add_all([role, template, member])
        session.flush()
        member.roles = [role]

        old = Period(
            label="Janeiro",
            start_date=date(2026, 1, 1),
            end_date=date(2026, 1, 31),
            status="published",
            full_participation=True,
            limit_days=30,
            continuity_weight="medium",
            recurrence="{}",
        )
        session.add(old)
        session.flush()
        for offset in range(6):
            event = Event(
                period_id=old.id,
                date=date(2026, 1, 2 + offset),
                template_id=template.id,
            )
            session.add(event)
            session.flush()
            session.add(
                Assignment(event_id=event.id, role_id=role.id, slot_index=1, member_id=member.id)
            )

        current = create_period(
            session,
            label="Março",
            start_date=date(2026, 3, 1),
            end_date=date(2026, 3, 31),
        )
        event = Event(period_id=current.id, date=date(2026, 3, 4), template_id=template.id)
        session.add(event)
        session.flush()
        session.add(
            Assignment(event_id=event.id, role_id=role.id, slot_index=1, member_id=member.id)
        )
        session.flush()
        assert _publish_violations(session, current) == []


def test_pdf_and_png_are_generated_on_demand(client, seeded):
    from src.db.models import Period

    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Novembro 2026"))
        assert period.publication.pdf_path is None

    pdf = client.get(f"/api/publications/{period.id}/pdf")
    assert pdf.status_code == 200
    assert pdf.content[:4] == b"%PDF"

    png = client.get(f"/api/publications/{period.id}/png")
    assert png.status_code == 200
    assert png.content[:8] == b"\x89PNG\r\n\x1a\n"

    with session_scope() as session:
        publication = session.scalar(select(Publication))
        assert publication.pdf_path and publication.png_path
        assert publication.rendered_at is not None


def test_download_rebuilds_the_document_after_an_edit(client, seeded):
    from itertools import combinations

    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Novembro 2026"))
        period_id = period.id

    first = client.get(f"/api/publications/{period_id}/pdf")
    assert first.status_code == 200

    schedule = client.get(f"/api/periods/{period_id}/schedule").json()
    pair = None
    for event in schedule["events"]:
        filled = [slot for slot in event["slots"] if slot["member_id"]]
        for source, target in combinations(filled, 2):
            if source["role_id"] == target["role_id"]:
                pair = (source, target)
                break
        if pair:
            break
    assert pair, "o seed precisa de duas vagas preenchidas do mesmo papel"

    moved = client.post(
        "/api/assignments/move",
        json={"from_id": pair[0]["id"], "to_id": pair[1]["id"]},
    )
    assert moved.status_code == 200, moved.text

    with session_scope() as session:
        publication = session.scalar(select(Publication).where(Publication.period_id == period_id))
        assert publication.rendered_at is not None
        assert publication.updated_at > publication.rendered_at

    second = client.get(f"/api/publications/{period_id}/pdf")
    assert second.status_code == 200
    assert second.content != first.content

    with session_scope() as session:
        publication = session.scalar(select(Publication).where(Publication.period_id == period_id))
        assert publication.rendered_at is not None
        assert publication.rendered_at >= publication.updated_at


def test_unpublish_is_blocked_while_another_period_is_in_preparation(seeded):
    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Novembro 2026"))
        with pytest.raises(ValueError, match="preparação"):
            unpublish(session, period.id)


def test_republish_without_changes_keeps_updated_at(seeded):
    with session_scope() as session:
        period = session.scalar(select(Period).where(Period.label == "Novembro 2026"))
        before = period.publication.updated_at
        publish(session, period.id)
        session.refresh(period.publication)
        assert period.publication.updated_at == before
