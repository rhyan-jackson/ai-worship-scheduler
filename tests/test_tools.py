from __future__ import annotations

from sqlalchemy import select

from src.db.models import Member, Role
from src.db.session import session_scope
from src.services.backups import backup, list_backups, restore
from src.services.csv_io import export_table, import_table, preview_table


def test_members_csv_roundtrip(seeded):
    with session_scope() as session:
        filename, content = export_table(session, "members")
        assert filename == "members.csv"
        assert content.startswith(b"\xef\xbb\xbf")
        preview = preview_table(session, "members", content)
        assert preview["rows"] == 8
        assert "name" in preview["columns"]

    with session_scope() as session:
        report = import_table(session, "members", content)
        assert report["rows"] == 8
        assert report["created"] == 0
        assert len(session.scalars(select(Member)).all()) == 8


def test_roles_csv_import_creates_new_rows(seeded):
    content = b"id,name\n1,Sonoplastia\n99,Apoio\n"
    with session_scope() as session:
        report = import_table(session, "roles", content)
        assert report["created"] == 1
        assert session.scalar(select(Role).where(Role.name == "Apoio")) is not None


def test_backup_and_restore(app_env, seeded):
    path = backup("test")
    assert path.exists()
    assert any(item["name"] == path.name for item in list_backups())

    with session_scope() as session:
        member = session.scalar(select(Member).where(Member.name == "Ana Ribeiro"))
        member.name = "Nome Alterado"
        member.name_key = "nomealterado"

    with session_scope() as session:
        assert session.scalar(select(Member).where(Member.name == "Nome Alterado")) is not None

    restore(path)

    with session_scope() as session:
        assert session.scalar(select(Member).where(Member.name == "Ana Ribeiro")) is not None
        assert session.scalar(select(Member).where(Member.name == "Nome Alterado")) is None


def test_events_csv_import_rebuilds_recurrence(seeded):
    from src.db.models import Event, Period
    from src.services.csv_io import export_table, import_table

    with session_scope() as session:
        period = session.scalar(
            select(Period).where(Period.label == "Dezembro 2026")
        )
        _name, content = export_table(session, "events")
        for event in session.scalars(
            select(Event).where(Event.period_id == period.id)
        ).all():
            session.delete(event)
        period.recurrence = "{}"
        session.flush()
        import_table(session, "events", content)
        session.expire(period, ["events"])
        assert period.recurrence not in {"", "{}", None}
