from __future__ import annotations

from fastapi import APIRouter

from src.services.templates import (
    create_template,
    delete_template,
    duplicate_template,
    list_templates,
    template_capacity_warnings,
    update_template,
)

from ..deps import SessionDep
from ..schemas import TemplateBody

router = APIRouter(tags=["templates"])


@router.get("/templates")
def get_templates(session: SessionDep) -> list[dict]:
    return list_templates(session)


@router.get("/templates/warnings")
def get_template_warnings(session: SessionDep) -> list[dict]:
    return template_capacity_warnings(session)


@router.post("/templates", status_code=201)
def post_template(body: TemplateBody, session: SessionDep) -> dict:
    template = create_template(session, body.name, [rule.model_dump() for rule in body.rules])
    return {"id": template.id, "name": template.name}


@router.put("/templates/{template_id}")
def put_template(template_id: int, body: TemplateBody, session: SessionDep) -> dict:
    template = update_template(
        session, template_id, body.name, [rule.model_dump() for rule in body.rules]
    )
    return {"id": template.id, "name": template.name}


@router.post("/templates/{template_id}/duplicate", status_code=201)
def post_duplicate(template_id: int, session: SessionDep) -> dict:
    template = duplicate_template(session, template_id)
    return {"id": template.id, "name": template.name}


@router.delete("/templates/{template_id}", status_code=204)
def remove_template(template_id: int, session: SessionDep) -> None:
    delete_template(session, template_id)
