from __future__ import annotations

from datetime import date

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db.models import Assignment, Member, Role, Unavailability
from .common import audit, member_color, name_key
from .templates import role_to_dict


def member_to_dict(member: Member, load: int = 0) -> dict:
    return {
        "id": member.id,
        "name": member.name,
        "name_key": member.name_key,
        "color": member.color,
        "max_shifts": member.max_shifts,
        "active": member.active,
        "roles": [role_to_dict(role) for role in sorted(member.roles, key=lambda r: r.name)],
        "load": load,
    }


def list_members(session: Session, load_by_member: dict[int, int] | None = None) -> list[dict]:
    loads = load_by_member or {}
    members = session.scalars(select(Member).order_by(Member.name)).all()
    return [member_to_dict(member, loads.get(member.id, 0)) for member in members]


def get_member(session: Session, member_id: int) -> Member:
    member = session.get(Member, member_id)
    if not member:
        raise ValueError("Membro não encontrado.")
    return member


def _sync_roles(session: Session, member: Member, role_ids: list[int]) -> None:
    roles = []
    for role_id in dict.fromkeys(role_ids):
        role = session.get(Role, int(role_id))
        if not role:
            raise ValueError("Papel inválido.")
        roles.append(role)
    member.roles = roles


def create_member(
    session: Session,
    *,
    name: str,
    role_ids: list[int],
    max_shifts: int = 4,
    active: bool = True,
    color: str | None = None,
) -> Member:
    name = name.strip()
    if not name:
        raise ValueError("O nome do membro é obrigatório.")
    key = name_key(name)
    if session.scalar(select(Member).where(Member.name_key == key)):
        raise ValueError(f"Já existe um membro chamado “{name}”.")
    if max_shifts < 0:
        raise ValueError("O limite de escalas não pode ser negativo.")
    member = Member(
        name=name,
        name_key=key,
        color=color or "",
        max_shifts=max_shifts,
        active=active,
    )
    session.add(member)
    session.flush()
    if not member.color:
        member.color = member_color(member.id)
    _sync_roles(session, member, role_ids)
    audit(session, "member.create", entity="member", detail={"id": member.id, "name": name})
    return member


def update_member(
    session: Session,
    member_id: int,
    *,
    name: str | None = None,
    role_ids: list[int] | None = None,
    max_shifts: int | None = None,
    active: bool | None = None,
    color: str | None = None,
) -> Member:
    member = get_member(session, member_id)
    if name is not None:
        name = name.strip()
        if not name:
            raise ValueError("O nome do membro é obrigatório.")
        key = name_key(name)
        duplicate = session.scalar(
            select(Member).where(Member.name_key == key, Member.id != member_id)
        )
        if duplicate:
            raise ValueError(f"Já existe um membro chamado “{name}”.")
        member.name = name
        member.name_key = key
    if max_shifts is not None:
        if max_shifts < 0:
            raise ValueError("O limite de escalas não pode ser negativo.")
        member.max_shifts = max_shifts
    if active is not None:
        member.active = active
    if color:
        member.color = color
    if role_ids is not None:
        _sync_roles(session, member, role_ids)
    audit(session, "member.update", entity="member", detail={"id": member.id, "name": member.name})
    return member


def delete_member(session: Session, member_id: int) -> None:
    member = get_member(session, member_id)
    used = session.scalar(
        select(func.count()).select_from(Assignment).where(Assignment.member_id == member_id)
    )
    if used:
        raise ValueError("Este membro aparece em uma escala. Desative-o em vez de excluir.")
    audit(session, "member.delete", entity="member", detail={"id": member.id, "name": member.name})
    session.delete(member)


def list_unavailabilities(session: Session, member_id: int | None = None) -> list[dict]:
    query = select(Unavailability).order_by(Unavailability.date)
    if member_id is not None:
        query = query.where(Unavailability.member_id == member_id)
    return [
        {
            "id": row.id,
            "member_id": row.member_id,
            "date": row.date.isoformat(),
            "reason": row.reason,
        }
        for row in session.scalars(query)
    ]


def set_unavailability(
    session: Session,
    member_id: int,
    day: date,
    *,
    reason: str | None = None,
    unavailable: bool = True,
) -> dict | None:
    get_member(session, member_id)
    row = session.scalar(
        select(Unavailability).where(
            Unavailability.member_id == member_id, Unavailability.date == day
        )
    )
    if unavailable:
        if row:
            row.reason = reason
        else:
            row = Unavailability(member_id=member_id, date=day, reason=reason)
            session.add(row)
        session.flush()
        audit(
            session,
            "unavailability.set",
            entity="member",
            detail={"member_id": member_id, "date": day.isoformat()},
        )
        return {
            "id": row.id,
            "member_id": row.member_id,
            "date": row.date.isoformat(),
            "reason": row.reason,
        }
    if row:
        session.delete(row)
        audit(
            session,
            "unavailability.clear",
            entity="member",
            detail={"member_id": member_id, "date": day.isoformat()},
        )
    return None
