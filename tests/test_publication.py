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
