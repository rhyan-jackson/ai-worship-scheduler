from __future__ import annotations

from fastapi import APIRouter, File, Form, UploadFile
from fastapi.responses import Response

from src.services.backups import backup
from src.services.csv_io import (
    TABLE_NAMES,
    export_bundle,
    export_publication,
    export_table,
    import_publication,
    import_table,
    preview_publication,
    preview_table,
)

from ..deps import SessionDep

router = APIRouter(tags=["csv"])


@router.get("/csv/tables")
def list_tables() -> list[str]:
    return TABLE_NAMES


@router.get("/csv/table/{table}")
def download_table(table: str, session: SessionDep):
    filename, content = export_table(session, table)
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/csv/publication/{period_id}")
def download_publication(period_id: int, session: SessionDep):
    filename, content = export_publication(session, period_id)
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/csv/bundle")
def download_bundle(session: SessionDep):
    filename, content = export_bundle(session)
    return Response(
        content=content,
        media_type="application/zip",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/csv/preview")
async def post_preview(
    session: SessionDep,
    file: UploadFile = File(...),
    kind: str = Form("publication"),
    table: str | None = Form(None),
) -> dict:
    content = await file.read()
    if kind == "table":
        if not table:
            raise ValueError("Escolha a tabela.")
        return preview_table(session, table, content)
    return preview_publication(session, content)


@router.post("/csv/import")
async def post_import(
    session: SessionDep,
    file: UploadFile = File(...),
    kind: str = Form("publication"),
    table: str | None = Form(None),
    dry_run: bool = Form(True),
) -> dict:
    content = await file.read()
    if dry_run:
        if kind == "table":
            if not table:
                raise ValueError("Escolha a tabela.")
            return {"dry_run": True, "preview": preview_table(session, table, content)}
        return {"dry_run": True, "preview": preview_publication(session, content)}
    try:
        backup("pre-csv-import")
    except ValueError:
        pass
    if kind == "table":
        if not table:
            raise ValueError("Escolha a tabela.")
        return import_table(session, table, content)
    return import_publication(session, content)
