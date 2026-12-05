from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter
from sqlalchemy import select

from src.db.models import Period, Publication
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
            period.publication.rendered_at.isoformat()
            if period.publication.rendered_at
            else None
        )
    return detail


@router.get("/publications/{period_id}/pdf")
def get_publication_pdf(period_id: int, session: SessionDep):
    from fastapi import HTTPException
    from fastapi.responses import FileResponse

    from src.services.common import now_utc
    from src.services.export import render_period

    period = session.get(Period, period_id)
    if not period or not period.publication:
        raise HTTPException(status_code=404, detail="Período não publicado.")
    path = period.publication.pdf_path
    if not path or not Path(path).exists():
        path = render_period(session, period_id)["pdf"]
        period.publication.pdf_path = path
        period.publication.rendered_at = now_utc()
        session.flush()
    return FileResponse(path, media_type="application/pdf", filename=Path(path).name)


@router.get("/publications/{period_id}/png")
def get_publication_png(period_id: int, session: SessionDep):
    from fastapi import HTTPException
    from fastapi.responses import FileResponse

    from src.services.common import now_utc
    from src.services.export import render_period

    period = session.get(Period, period_id)
    if not period or not period.publication:
        raise HTTPException(status_code=404, detail="Período não publicado.")
    path = period.publication.png_path
    if not path or not Path(path).exists():
        path = render_period(session, period_id)["png"]
        period.publication.png_path = path
        period.publication.rendered_at = now_utc()
        session.flush()
    return FileResponse(path, media_type="image/png", filename=Path(path).name)
