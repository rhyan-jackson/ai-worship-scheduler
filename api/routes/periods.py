from __future__ import annotations

from pathlib import Path

from fastapi import APIRouter, HTTPException
from fastapi.responses import FileResponse

from src.services.backups import backup
from src.services.csv_io import export_publication
from src.services.periods import (
    add_event,
    apply_draft,
    create_period,
    delete_event,
    delete_period,
    get_period,
    list_periods,
    period_detail,
    publish,
    recurrence_map,
    set_custom_demand,
    unpublish,
    update_event,
    update_period,
)
from src.services.scheduling import (
    move_manual_assignment,
    save_manual_assignment,
    schedule_overview,
    set_pinned,
)

from ..deps import SessionDep
from ..schemas import (
    AssignmentBody,
    AssignmentMoveBody,
    CustomDemandBody,
    EventCreate,
    EventUpdate,
    PeriodCreate,
    PeriodUpdate,
    PublishBody,
)

router = APIRouter(tags=["periods"])


@router.get("/periods")
def get_periods(session: SessionDep) -> list[dict]:
    return list_periods(session)


@router.post("/periods", status_code=201)
def post_period(body: PeriodCreate, session: SessionDep) -> dict:
    period = create_period(
        session,
        label=body.label,
        start_date=body.start_date,
        end_date=body.end_date,
        full_participation=body.full_participation,
        limit_days=body.limit_days,
        continuity_weight=body.continuity_weight,
    )
    return {"id": period.id}


@router.get("/periods/{period_id}")
def get_period_detail(period_id: int, session: SessionDep) -> dict:
    return period_detail(session, period_id)


@router.patch("/periods/{period_id}")
def patch_period(period_id: int, body: PeriodUpdate, session: SessionDep) -> dict:
    if body.recurrence is not None or body.extras is not None:
        current = get_period(session, period_id)
        period = apply_draft(
            session,
            period_id,
            label=body.label or current.label,
            start_date=body.start_date or current.start_date,
            end_date=body.end_date or current.end_date,
            full_participation=(
                current.full_participation
                if body.full_participation is None
                else body.full_participation
            ),
            continuity_weight=body.continuity_weight or current.continuity_weight,
            recurrence=(
                body.recurrence if body.recurrence is not None else recurrence_map(current)
            ),
            extras=(
                [extra.model_dump() for extra in body.extras]
                if body.extras is not None
                else [
                    {
                        "date": event.date,
                        "template_id": event.template_id,
                        "name": event.name,
                    }
                    for event in current.events
                    if event.origin == "extra"
                ]
            ),
        )
    else:
        period = update_period(session, period_id, **body.model_dump(exclude_unset=True))
    return {"id": period.id, "status": period.status}


@router.delete("/periods/{period_id}", status_code=204)
def remove_period(period_id: int, session: SessionDep) -> None:
    delete_period(session, period_id)
    session.commit()


@router.post("/periods/{period_id}/events", status_code=201)
def post_event(period_id: int, body: EventCreate, session: SessionDep) -> dict:
    event = add_event(session, period_id, body.date, body.template_id, body.name)
    return {"id": event.id, "date": event.date.isoformat()}


@router.patch("/events/{event_id}")
def patch_event(event_id: int, body: EventUpdate, session: SessionDep) -> dict:
    fields = body.model_dump(exclude_unset=True)
    if not fields:
        raise ValueError("Informe ao menos um campo para atualizar a data.")
    event = update_event(session, event_id, **fields)
    return {"id": event.id, "template_id": event.template_id, "name": event.name}


@router.delete("/events/{event_id}", status_code=204)
def remove_event(event_id: int, session: SessionDep) -> None:
    delete_event(session, event_id)


@router.put("/events/{event_id}/demands")
def put_demand(event_id: int, body: CustomDemandBody, session: SessionDep) -> dict:
    row = set_custom_demand(session, event_id, body.role_id, body.min_qty, body.max_qty, body.note)
    return {"id": row.id if row else None}


@router.get("/periods/{period_id}/schedule")
def get_schedule(period_id: int, session: SessionDep) -> dict:
    return schedule_overview(session, period_id)


@router.post("/periods/{period_id}/publish")
def post_publish(period_id: int, body: PublishBody, session: SessionDep) -> dict:
    try:
        backup("pre-publish")
    except ValueError:
        pass
    publication = publish(session, period_id, body.notes)
    return {
        "period_id": period_id,
        "published_at": publication.published_at.isoformat() if publication.published_at else None,
    }


@router.post("/periods/{period_id}/unpublish")
def post_unpublish(period_id: int, session: SessionDep) -> dict:
    try:
        backup("pre-unpublish")
    except ValueError:
        pass
    unpublish(session, period_id)
    return {"period_id": period_id, "status": "draft"}


@router.post("/assignments/move")
def post_assignment_move(body: AssignmentMoveBody, session: SessionDep) -> dict:
    moved = move_manual_assignment(session, body.from_id, body.to_id)
    return {
        "assignments": [
            {
                "id": item.id,
                "member_id": item.member_id,
                "pinned": item.pinned,
                "source": item.source,
            }
            for item in moved
        ]
    }


@router.patch("/assignments/{assignment_id}")
def patch_assignment(assignment_id: int, body: AssignmentBody, session: SessionDep) -> dict:
    if "member_id" not in body.model_fields_set and body.pinned is not None:
        assignment = set_pinned(session, assignment_id, body.pinned)
    else:
        assignment = save_manual_assignment(
            session, assignment_id, member_id=body.member_id, pinned=body.pinned
        )
    return {
        "id": assignment.id,
        "member_id": assignment.member_id,
        "pinned": assignment.pinned,
        "source": assignment.source,
    }


@router.post("/periods/{period_id}/export")
def post_export(period_id: int, session: SessionDep) -> dict:
    from src.services.common import now_utc
    from src.services.export import render_period

    result = render_period(session, period_id)
    period = get_period(session, period_id)
    if period.publication:
        period.publication.pdf_path = result["pdf"]
        period.publication.png_path = result["png"]
        period.publication.rendered_at = now_utc()
    return result


@router.get("/periods/{period_id}/export-csv")
def get_publication_csv(period_id: int, session: SessionDep):
    from fastapi.responses import Response

    filename, content = export_publication(session, period_id)
    return Response(
        content=content,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/files")
def get_file(path: str):

    root = Path(__import__("os").environ.get("APP_OUT_DIR", Path.cwd() / "out")).resolve()
    target = Path(path).resolve()
    if not str(target).startswith(str(root)) or not target.exists():
        raise HTTPException(status_code=404, detail="Arquivo não encontrado.")
    return FileResponse(target)
