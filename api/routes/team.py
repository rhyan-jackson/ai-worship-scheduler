from __future__ import annotations

from fastapi import APIRouter

from src.services.team import (
    create_member,
    delete_member,
    get_member,
    list_members,
    list_unavailabilities,
    member_to_dict,
    set_unavailability,
    update_member,
)
from src.services.templates import (
    create_role,
    delete_role,
    list_roles,
    rename_role,
)

from ..deps import SessionDep
from ..schemas import MemberCreate, MemberUpdate, RoleBody, UnavailabilityBody

router = APIRouter(tags=["team"])


@router.get("/members")
def get_members(session: SessionDep) -> list[dict]:
    return list_members(session)


@router.post("/members", status_code=201)
def post_member(body: MemberCreate, session: SessionDep) -> dict:
    member = create_member(
        session,
        name=body.name,
        role_ids=body.role_ids,
        max_shifts=body.max_shifts,
        active=body.active,
        color=body.color,
    )
    return member_to_dict(member)


@router.patch("/members/{member_id}")
def patch_member(member_id: int, body: MemberUpdate, session: SessionDep) -> dict:
    member = update_member(session, member_id, **body.model_dump(exclude_unset=True))
    return member_to_dict(member)


@router.delete("/members/{member_id}", status_code=204)
def remove_member(member_id: int, session: SessionDep) -> None:
    delete_member(session, member_id)


@router.get("/members/{member_id}")
def get_one_member(member_id: int, session: SessionDep) -> dict:
    return member_to_dict(get_member(session, member_id))


@router.get("/unavailabilities")
def get_unavailabilities(session: SessionDep, member_id: int | None = None) -> list[dict]:
    return list_unavailabilities(session, member_id)


@router.put("/unavailabilities")
def put_unavailability(body: UnavailabilityBody, session: SessionDep) -> dict:
    row = set_unavailability(
        session,
        body.member_id,
        body.date,
        reason=body.reason,
        unavailable=body.unavailable,
    )
    return {"unavailability": row}


@router.get("/roles")
def get_roles(session: SessionDep) -> list[dict]:
    return list_roles(session)


@router.post("/roles", status_code=201)
def post_role(body: RoleBody, session: SessionDep) -> dict:
    role = create_role(session, body.name)
    return {"id": role.id, "name": role.name}


@router.patch("/roles/{role_id}")
def patch_role(role_id: int, body: RoleBody, session: SessionDep) -> dict:
    role = rename_role(session, role_id, body.name)
    return {"id": role.id, "name": role.name}


@router.delete("/roles/{role_id}", status_code=204)
def remove_role(role_id: int, session: SessionDep) -> None:
    delete_role(session, role_id)
