from __future__ import annotations

import argparse
from datetime import date

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from .db import Base
from .db.models import (
    ActivityLog,
    Assignment,
    CustomDemand,
    Event,
    Member,
    MemberRole,
    Period,
    Publication,
    Role,
    Setting,
    Template,
    TemplateRule,
    Unavailability,
)
from .db.session import get_engine, session_scope
from .services.common import member_color, name_key
from .services.periods import generate_events, publish
from .services.scheduling import solve_period

MEMBERS = [
    ("Ana Ribeiro", ["Sonoplastia"], 6),
    ("Bruno Salles", ["Sonoplastia", "Louvor"], 5),
    ("Carla Nunes", ["Louvor"], 5),
    ("Diego Alves", ["Projeção"], 4),
    ("Elisa Prado", ["Sonoplastia", "Projeção"], 5),
    ("Felipe Costa", ["Louvor"], 4),
    ("Gabi Moreira", ["Sonoplastia"], 4),
    ("Hugo Lima", ["Louvor", "Projeção"], 4),
]

ROLES = ["Sonoplastia", "Louvor", "Projeção"]

TEMPLATES = {
    "Quarta": [("Sonoplastia", 1, 1), ("Projeção", 0, 1)],
    "Domingo": [("Sonoplastia", 2, 2), ("Louvor", 2, 2), ("Projeção", 1, 1)],
}


def _clear(session: Session) -> None:
    for model in (
        ActivityLog,
        Assignment,
        CustomDemand,
        Event,
        Publication,
        Unavailability,
        MemberRole,
        TemplateRule,
        Period,
        Template,
        Member,
        Role,
        Setting,
    ):
        session.execute(delete(model))
    session.flush()


def seed(session: Session, *, reset: bool = False) -> dict:
    if reset:
        _clear(session)
    if session.scalar(select(Period)):
        return {"skipped": True, "reason": "já existem períodos"}

    settings = {
        "church_name": "Igreja Esperança",
        "church_subtitle": "Escala de voluntários",
        "default_full_participation": "true",
        "default_continuity_weight": "medium",
    }
    for key, value in settings.items():
        session.merge(Setting(key=key, value=value))

    roles = {}
    for role_name in ROLES:
        role = Role(name=role_name)
        session.add(role)
        session.flush()
        roles[role_name] = role

    members = {}
    for name, role_names, max_shifts in MEMBERS:
        member = Member(
            name=name,
            name_key=name_key(name),
            color="",
            max_shifts=max_shifts,
            active=True,
        )
        session.add(member)
        session.flush()
        member.color = member_color(member.id)
        member.roles = [roles[item] for item in role_names]
        members[name] = member

    templates = {}
    for template_name, rules in TEMPLATES.items():
        template = Template(name=template_name)
        session.add(template)
        session.flush()
        for role_name, min_qty, max_qty in rules:
            session.add(
                TemplateRule(
                    template_id=template.id,
                    role_id=roles[role_name].id,
                    min_qty=min_qty,
                    max_qty=max_qty,
                )
            )
        templates[template_name] = template

    previous = Period(
        label="Novembro 2026",
        start_date=date(2026, 11, 1),
        end_date=date(2026, 11, 29),
        status="draft",
        full_participation=True,
        limit_days=30,
        continuity_weight="medium",
        recurrence=f'{{"2": {templates["Quarta"].id}, "6": {templates["Domingo"].id}}}',
    )
    session.add(previous)
    session.flush()
    generate_events(
        session,
        previous.id,
        {2: templates["Quarta"].id, 6: templates["Domingo"].id},
    )
    session.flush()
    result = solve_period(session, previous.id, time_limit=15)
    if result.status in {"optimal", "feasible"}:
        publish(session, previous.id, notes="Publicação de demonstração.")
    else:
        previous.status = "draft"

    current = Period(
        label="Dezembro 2026",
        start_date=date(2026, 12, 2),
        end_date=date(2026, 12, 30),
        status="draft",
        full_participation=True,
        limit_days=30,
        continuity_weight="medium",
        recurrence=f'{{"2": {templates["Quarta"].id}, "6": {templates["Domingo"].id}}}',
    )
    session.add(current)
    session.flush()
    generate_events(
        session,
        current.id,
        {2: templates["Quarta"].id, 6: templates["Domingo"].id},
    )
    for day in (date(2026, 12, 2), date(2026, 12, 16), date(2026, 12, 23)):
        session.add(
            Unavailability(
                member_id=members["Elisa Prado"].id,
                date=day,
                reason="Viagem",
            )
        )
    session.add(
        Unavailability(
            member_id=members["Diego Alves"].id,
            date=date(2026, 12, 6),
            reason="Compromisso",
        )
    )
    session.flush()
    return {
        "skipped": False,
        "members": len(MEMBERS),
        "roles": len(ROLES),
        "templates": len(TEMPLATES),
        "periods": 2,
        "previous_status": previous.status,
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Carrega dados de demonstração.")
    parser.add_argument("--reset", action="store_true", help="Limpa o banco antes de semear.")
    args = parser.parse_args()
    Base.metadata.create_all(get_engine())
    with session_scope() as session:
        report = seed(session, reset=args.reset)
    print(report)


if __name__ == "__main__":
    main()
