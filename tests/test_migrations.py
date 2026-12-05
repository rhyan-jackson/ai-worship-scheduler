from __future__ import annotations

from pathlib import Path

from sqlalchemy import inspect

from src.db.session import database_path, get_engine, reset_engine


def test_migrations_reach_head_with_new_columns(tmp_path, monkeypatch):
    monkeypatch.setenv("APP_DATA_DIR", str(tmp_path / "data"))
    reset_engine()

    from alembic import command
    from alembic.config import Config

    root = Path(__file__).resolve().parents[1]
    config = Config(str(root / "alembic.ini"))
    config.set_main_option("script_location", str(root / "migrations"))
    command.upgrade(config, "head")

    engine = get_engine()
    inspector = inspect(engine)
    periods = {column["name"] for column in inspector.get_columns("periods")}
    events = {column["name"] for column in inspector.get_columns("events")}
    publications = {column["name"] for column in inspector.get_columns("publications")}
    assert "recurrence" in periods
    assert {"name", "origin"} <= events
    assert "rendered_at" in publications
    assert database_path().exists()
    reset_engine()
