from __future__ import annotations

import pytest

from src.db import Base
from src.db.session import get_engine, reset_engine, session_scope


@pytest.fixture()
def app_env(tmp_path, monkeypatch):
    monkeypatch.setenv("APP_DATA_DIR", str(tmp_path / "data"))
    monkeypatch.setenv("APP_OUT_DIR", str(tmp_path / "out"))
    reset_engine()
    Base.metadata.create_all(get_engine())
    yield tmp_path
    reset_engine()


@pytest.fixture()
def seeded(app_env):
    from src.seed import seed

    with session_scope() as session:
        report = seed(session)
    assert report["skipped"] is False
    return report


@pytest.fixture()
def client(app_env):
    from fastapi.testclient import TestClient

    from api.main import app

    with TestClient(app) as test_client:
        yield test_client
