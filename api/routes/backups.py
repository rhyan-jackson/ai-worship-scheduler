from __future__ import annotations

import tempfile
from pathlib import Path

from fastapi import APIRouter, File, UploadFile

from src.services.backups import backup, list_backups, restore

router = APIRouter(tags=["backups"])


@router.get("/backups")
def get_backups() -> list[dict]:
    return list_backups()


@router.post("/backups")
def post_backup() -> dict:
    path = backup("manual")
    return {"path": str(path), "name": path.name}


@router.post("/backups/restore")
async def post_restore(file: UploadFile = File(...)) -> dict:
    content = await file.read()
    with tempfile.NamedTemporaryFile(suffix=".db", delete=False) as handle:
        handle.write(content)
        temp_path = Path(handle.name)
    try:
        restore(temp_path)
    finally:
        temp_path.unlink(missing_ok=True)
    return {"status": "restored"}
