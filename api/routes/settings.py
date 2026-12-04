from __future__ import annotations

from fastapi import APIRouter

from src.services.common import get_settings, set_settings

from ..deps import SessionDep
from ..schemas import SettingsBody

router = APIRouter(tags=["settings"])


@router.get("/settings")
def read_settings(session: SessionDep) -> dict:
    return get_settings(session)


@router.put("/settings")
def write_settings(body: SettingsBody, session: SessionDep) -> dict:
    return set_settings(session, {key: str(value) for key, value in body.values.items()})
