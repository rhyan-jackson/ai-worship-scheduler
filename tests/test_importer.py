from __future__ import annotations

import shutil
from pathlib import Path

from sqlalchemy import select

from src.db.models import Assignment, Event, Member, Period, Unavailability
from src.db.session import session_scope
from src.importer import import_legacy

ROOT = Path(__file__).resolve().parents[1]


def test_import_example_files(app_env):
    with session_scope() as session:
        report = import_legacy(session, ROOT / "example", ROOT / "out")
        assert report["members"] == 5
        assert report["templates"] == 2
        assert report["events"] == 8
        period = session.get(Period, report["period"])
        assert period is not None
        assert period.start_date.isoformat() == "2026-04-04"
        assert period.end_date.isoformat() == "2026-04-26"
        assert len(period.events) == 8


def test_import_is_idempotent_and_keeps_ids(app_env):
    with session_scope() as session:
        import_legacy(session, ROOT / "example", ROOT / "out")
        member_ids = sorted(member.id for member in session.scalars(select(Member)))
    with session_scope() as session:
        second = import_legacy(session, ROOT / "example", ROOT / "out")
        member_ids_after = sorted(member.id for member in session.scalars(select(Member)))
        assert second["members"] == 0
        assert member_ids == member_ids_after
        assert second["events"] == 0
        assert len(session.scalars(select(Period)).all()) == 1
        assert len(session.scalars(select(Event)).all()) == 8


def test_import_resolves_unavailabilities_by_member_id(app_env):
    with session_scope() as session:
        import_legacy(session, ROOT / "example", ROOT / "out")
        rows = session.scalars(select(Unavailability)).all()
        assert len(rows) == 3
        assert {row.member.name for row in rows} == {"Bruno Costa", "Ana Silva"}


def test_import_assigns_members_from_history_csv(app_env, tmp_path):
    source = tmp_path / "legacy"
    shutil.copytree(ROOT / "example", source)
    (source / "history.csv").write_text(
        "date,event,role,member_name,member_id\n"
        "04/04/2026,Jovens,Vocal 1,Ana Silva,1\n"
        "05/04/2026,Domingo,Vocal 1,Ana Silva,1\n"
        "05/04/2026,Domingo,Bateria 1,Bruno Costa,2\n",
        encoding="utf-8",
    )
    with session_scope() as session:
        report = import_legacy(session, source, ROOT / "out")
        assert report["assignments"] == 3
        filled = sum(1 for row in session.scalars(select(Assignment)) if row.member_id is not None)
        assert filled == 3
