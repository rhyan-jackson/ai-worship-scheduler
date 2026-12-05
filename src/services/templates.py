from __future__ import annotations

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from ..db.models import Assignment, CustomDemand, Member, MemberRole, Role, Template, TemplateRule
from .common import audit


def role_to_dict(role: Role) -> dict:
    return {"id": role.id, "name": role.name}


def list_roles(session: Session) -> list[dict]:
    return [role_to_dict(role) for role in session.scalars(select(Role).order_by(Role.name))]


def create_role(session: Session, name: str) -> Role:
    name = name.strip()
    if not name:
        raise ValueError("O nome do papel é obrigatório.")
    existing = session.scalar(select(Role).where(func.lower(Role.name) == name.lower()))
    if existing:
        raise ValueError(f"Já existe um papel chamado “{name}”.")
    role = Role(name=name)
    session.add(role)
    session.flush()
    audit(session, "role.create", entity="role", detail={"id": role.id, "name": name})
    return role


def rename_role(session: Session, role_id: int, name: str) -> Role:
    role = session.get(Role, role_id)
    if not role:
        raise ValueError("Papel não encontrado.")
    name = name.strip()
    if not name:
        raise ValueError("O nome do papel é obrigatório.")
    duplicate = session.scalar(
        select(Role).where(func.lower(Role.name) == name.lower(), Role.id != role_id)
    )
    if duplicate:
        raise ValueError(f"Já existe um papel chamado “{name}”.")
    role.name = name
    audit(session, "role.update", entity="role", detail={"id": role.id, "name": name})
    return role


def delete_role(session: Session, role_id: int) -> None:
    role = session.get(Role, role_id)
    if not role:
        return
    used = session.scalar(
        select(func.count()).select_from(TemplateRule).where(TemplateRule.role_id == role_id)
    )
    if used:
        raise ValueError(
            "Este papel está em uso em um modelo. Remova-o dos modelos antes de excluir."
        )
    used = session.scalar(
        select(func.count()).select_from(Assignment).where(Assignment.role_id == role_id)
    )
    if used:
        raise ValueError("Este papel está em uso em uma escala. Desative-o em vez de excluir.")
    used = session.scalar(
        select(func.count()).select_from(CustomDemand).where(CustomDemand.role_id == role_id)
    )
    if used:
        raise ValueError("Este papel está em uso em uma exceção de demanda.")
    session.query(MemberRole).filter(MemberRole.role_id == role_id).delete()
    session.delete(role)
    audit(session, "role.delete", entity="role", detail={"id": role_id})


def rule_to_dict(rule: TemplateRule) -> dict:
    return {
        "id": rule.id,
        "role_id": rule.role_id,
        "role": rule.role.name if rule.role else None,
        "min_qty": rule.min_qty,
        "max_qty": rule.max_qty,
    }


def template_to_dict(template: Template, usage: int = 0) -> dict:
    return {
        "id": template.id,
        "name": template.name,
        "rules": [rule_to_dict(rule) for rule in sorted(template.rules, key=lambda r: r.role.name)],
        "usage": usage,
    }


def list_templates(session: Session) -> list[dict]:
    from ..db.models import Event

    used = dict(
        session.execute(select(Event.template_id, func.count()).group_by(Event.template_id)).all()
    )
    templates = session.scalars(select(Template).order_by(Template.name)).all()
    return [template_to_dict(t, used.get(t.id, 0)) for t in templates]


def get_template(session: Session, template_id: int) -> Template:
    template = session.get(Template, template_id)
    if not template:
        raise ValueError("Modelo não encontrado.")
    return template


def _apply_rules(session: Session, template: Template, rules: list[dict]) -> None:
    seen: set[int] = set()
    existing = {rule.role_id: rule for rule in template.rules}
    for item in rules:
        role_id = int(item["role_id"])
        min_qty = int(item.get("min_qty", 0))
        max_qty = int(item.get("max_qty", 0))
        if role_id in seen:
            raise ValueError("Um papel aparece mais de uma vez no mesmo modelo.")
        seen.add(role_id)
        if min_qty < 0 or max_qty < 0:
            raise ValueError("Quantidades não podem ser negativas.")
        if max_qty < min_qty:
            raise ValueError("O máximo precisa ser maior ou igual ao mínimo.")
        if max_qty == 0:
            if role_id in existing:
                session.delete(existing[role_id])
            continue
        if not session.get(Role, role_id):
            raise ValueError("Papel inválido no modelo.")
        if role_id in existing:
            existing[role_id].min_qty = min_qty
            existing[role_id].max_qty = max_qty
        else:
            session.add(
                TemplateRule(
                    template_id=template.id,
                    role_id=role_id,
                    min_qty=min_qty,
                    max_qty=max_qty,
                )
            )
    for role_id, rule in existing.items():
        if role_id not in seen:
            session.delete(rule)


def create_template(session: Session, name: str, rules: list[dict] | None = None) -> Template:
    name = name.strip()
    if not name:
        raise ValueError("O nome do modelo é obrigatório.")
    if session.scalar(select(Template).where(func.lower(Template.name) == name.lower())):
        raise ValueError(f"Já existe um modelo chamado “{name}”.")
    template = Template(name=name)
    session.add(template)
    session.flush()
    if rules:
        _apply_rules(session, template, rules)
    audit(session, "template.create", entity="template", detail={"id": template.id, "name": name})
    return template


def update_template(session: Session, template_id: int, name: str, rules: list[dict]) -> Template:
    template = get_template(session, template_id)
    name = name.strip()
    if not name:
        raise ValueError("O nome do modelo é obrigatório.")
    duplicate = session.scalar(
        select(Template).where(
            func.lower(Template.name) == name.lower(), Template.id != template_id
        )
    )
    if duplicate:
        raise ValueError(f"Já existe um modelo chamado “{name}”.")
    template.name = name
    _apply_rules(session, template, rules)
    audit(session, "template.update", entity="template", detail={"id": template.id, "name": name})
    return template


def duplicate_template(session: Session, template_id: int) -> Template:
    template = get_template(session, template_id)
    base = f"{template.name} (cópia)"
    name = base
    counter = 2
    while session.scalar(select(Template).where(func.lower(Template.name) == name.lower())):
        name = f"{base} {counter}"
        counter += 1
    copy = Template(name=name)
    session.add(copy)
    session.flush()
    for rule in template.rules:
        session.add(
            TemplateRule(
                template_id=copy.id,
                role_id=rule.role_id,
                min_qty=rule.min_qty,
                max_qty=rule.max_qty,
            )
        )
    audit(
        session,
        "template.duplicate",
        entity="template",
        detail={"from": template_id, "id": copy.id},
    )
    return copy


def delete_template(session: Session, template_id: int) -> None:
    template = get_template(session, template_id)
    from ..db.models import Event

    used = session.scalar(
        select(func.count()).select_from(Event).where(Event.template_id == template_id)
    )
    if used:
        raise ValueError("Este modelo está em uso em um período. Remova as datas antes de excluir.")
    session.delete(template)
    audit(
        session,
        "template.delete",
        entity="template",
        detail={"id": template_id, "name": template.name},
    )


def template_capacity_warnings(session: Session) -> list[dict]:
    warnings = []
    members = session.scalars(select(Member).where(Member.active.is_(True))).all()
    for template in session.scalars(select(Template)):
        for rule in template.rules:
            if rule.min_qty == 0:
                continue
            capable = sum(
                1 for member in members if any(r.id == rule.role_id for r in member.roles)
            )
            if capable < rule.min_qty:
                warnings.append(
                    {
                        "template_id": template.id,
                        "template": template.name,
                        "role_id": rule.role_id,
                        "role": rule.role.name,
                        "required": rule.min_qty,
                        "available": capable,
                    }
                )
    return warnings
