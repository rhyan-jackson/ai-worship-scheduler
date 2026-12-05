from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter
from sqlalchemy import select
from sqlalchemy.orm import Session

from src.db.models import Period, Publication
from src.services.common import now_utc
from src.services.export import render_period
from src.services.periods import _previous_published, period_detail

from ..deps import SessionDep

router = APIRouter(tags=["publications"])


@router.get("/publications")
def get_publications(session: SessionDep) -> list[dict]:
    rows = session.scalars(
        select(Publication).join(Period).order_by(Period.start_date.desc())
    ).all()
    result = []
    for publication in rows:
        period = publication.period
        filled = sum(
            1 for event in period.events for assignment in event.assignments if assignment.member_id
        )
        total = sum(len(event.assignments) for event in period.events)
        result.append(
            {
                "period_id": period.id,
                "label": period.label,
                "start_date": period.start_date.isoformat(),
                "end_date": period.end_date.isoformat(),
                "status": period.status,
                "published_at": publication.published_at.isoformat()
                if publication.published_at
                else None,
                "updated_at": publication.updated_at.isoformat()
                if publication.updated_at
                else None,
                "rendered_at": publication.rendered_at.isoformat()
                if publication.rendered_at
                else None,
                "notes": publication.notes,
                "pdf_path": publication.pdf_path,
                "png_path": publication.png_path,
                "filled": filled,
                "total": total,
                "previous": _previous_published(session, period),
            }
        )
    return result


@router.get("/publications/{period_id}")
def get_publication(period_id: int, session: SessionDep) -> dict:
    detail = period_detail(session, period_id)
    detail["pdf_path"] = None
    detail["png_path"] = None
    detail["notes"] = None
    period = session.get(Period, period_id)
    if period and period.publication:
        detail["pdf_path"] = period.publication.pdf_path
        detail["png_path"] = period.publication.png_path
        detail["notes"] = period.publication.notes
        detail["updated_at"] = period.publication.updated_at.isoformat()
        detail["rendered_at"] = (
            period.publication.rendered_at.isoformat() if period.publication.rendered_at else None
        )
    return detail


def _current_documents(session: Session, period: Period) -> tuple[str, str]:
    """Render again when the schedule changed after the last generation.

    The files are a cache of the database, never the source of truth. A download
    after an edit must carry the current schedule.
    """
    publication = period.publication
    if publication is None:
        raise ValueError("Período não publicado.")
    changed = bool(
        publication.updated_at
        and (publication.rendered_at is None or publication.updated_at > publication.rendered_at)
    )
    missing = (
        not publication.pdf_path
        or not publication.png_path
        or not Path(publication.pdf_path).exists()
        or not Path(publication.png_path).exists()
    )
    if changed or missing:
        paths = render_period(session, period.id)
        publication.pdf_path = paths["pdf"]
        publication.png_path = paths["png"]
        publication.rendered_at = now_utc()
        session.flush()
    return publication.pdf_path, publication.png_path


def _published_period(period_id: int, session: Session) -> Period:
    from fastapi import HTTPException

    period = session.get(Period, period_id)
    if not period or not period.publication:
        raise HTTPException(status_code=404, detail="Período não publicado.")
    return period


@router.get("/publications/{period_id}/pdf")
def get_publication_pdf(period_id: int, session: SessionDep):
    from fastapi.responses import FileResponse

    period = _published_period(period_id, session)
    path, _ = _current_documents(session, period)
    return FileResponse(
        path,
        media_type="application/pdf",
        filename=Path(path).name,
        headers={"Cache-Control": "no-store"},
    )


@router.get("/publications/{period_id}/png")
def get_publication_png(period_id: int, session: SessionDep):
    from fastapi.responses import FileResponse

    period = _published_period(period_id, session)
    _, path = _current_documents(session, period)
    return FileResponse(
        path,
        media_type="image/png",
        filename=Path(path).name,
        headers={"Cache-Control": "no-store"},
    )
