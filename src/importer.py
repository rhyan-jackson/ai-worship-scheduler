from __future__ import annotations

import argparse
import csv
import json
from datetime import date, datetime
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from .db import Base
from .db.models import (
    CustomDemand,
    Event,
    Member,
    Period,
    Role,
    Template,
    TemplateRule,
    Unavailability,
)
from .db.session import database_path, get_engine, session_scope
from .services.backups import backup
from .services.common import member_color, name_key
from .services.periods import build_demands, derive_recurrence, sync_assignments

PROJECT_ROOT = Path(__file__).resolve().parents[1]


def _date(value: str) -> date:
    value = value.strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y"):
        try:
            return datetime.strptime(value, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Data inválida: {value}")


def _read(path: Path) -> list[dict]:
    if not path.exists():
        return []
    text = path.read_text(encoding="utf-8-sig")
    return list(csv.DictReader(text.splitlines()))


def _role(session: Session, name: str) -> Role:
    role = session.scalar(select(Role).where(Role.name == name.strip()))
    if role is None:
        role = Role(name=name.strip())
        session.add(role)
        session.flush()
    return role


def _member(session: Session, name: str) -> Member | None:
    member = session.scalar(select(Member).where(Member.name_key == name_key(name)))
    return member


def import_legacy(session: Session, source: Path, out_dir: Path) -> dict:
    report = {
        "members": 0,
        "roles": 0,
        "templates": 0,
        "events": 0,
        "unavailabilities": 0,
        "assignments": 0,
        "custom_demands": 0,
        "period": None,
    }

    members_rows = _read(source / "members.csv")
    for row in members_rows:
        name = row["name"].strip()
        member = _member(session, name)
        if member is None:
            member = Member(
                name=name,
                name_key=name_key(name),
                color="",
                max_shifts=int(row.get("max_shifts") or 4),
                active=True,
            )
            session.add(member)
            session.flush()
            member.color = member_color(member.id)
            report["members"] += 1
        else:
            member.max_shifts = int(row.get("max_shifts") or member.max_shifts)
        role_names = [part.strip() for part in str(row.get("roles", "")).split(";") if part.strip()]
        roles = []
        for role_name in role_names:
            before = session.scalar(select(Role).where(Role.name == role_name))
            role = _role(session, role_name)
            if before is None:
                report["roles"] += 1
            roles.append(role)
        member.roles = roles

    templates: dict[str, Template] = {}
    for row in _read(source / "service_templates.csv"):
        name = row["event_template"].strip()
        template = session.scalar(select(Template).where(Template.name == name))
        if template is None:
            template = Template(name=name)
            session.add(template)
            session.flush()
            report["templates"] += 1
        session.query(TemplateRule).filter(TemplateRule.template_id == template.id).delete()
        templates[name] = template
    for row in _read(source / "service_templates.csv"):
        name = row["event_template"].strip()
        template = templates[name]
        _role_row = _role(session, row["role"])
        if _role_row.id not in {role.id for role in session.scalars(select(Role))}:
            report["roles"] += 1
        session.add(
            TemplateRule(
                template_id=template.id,
                role_id=_role_row.id,
                min_qty=int(row["min_qty"]),
                max_qty=int(row["max_qty"]),
            )
        )
    session.flush()

    schedule_rows = _read(source / "schedule.csv")
    if not schedule_rows:
        raise ValueError("schedule.csv está vazio; nada para importar.")
    dates = [_date(row["date"]) for row in schedule_rows]
    start, end = min(dates), max(dates)
    label = f"{start:%d/%m/%Y} a {end:%d/%m/%Y}"
    period = session.scalar(
        select(Period).where(Period.start_date == start, Period.end_date == end)
    )
    if period is None:
        period = Period(
            label=label,
            start_date=start,
            end_date=end,
            status="draft",
            full_participation=True,
            limit_days=30,
            continuity_weight="medium",
        )
        session.add(period)
        session.flush()
    report["period"] = period.id

    events: dict[date, Event] = {}
    for row in schedule_rows:
        day = _date(row["date"])
        template = templates[row["event_template"].strip()]
        event = session.scalar(select(Event).where(Event.period_id == period.id, Event.date == day))
        if event is None:
            event = Event(period_id=period.id, date=day, template_id=template.id)
            session.add(event)
            report["events"] += 1
        else:
            event.template_id = template.id
        events[day] = event
    session.flush()
    period.recurrence = json.dumps(
        {str(day): template for day, template in sorted(derive_recurrence(period).items())}
    )
    session.flush()

    for row in _read(source / "unavailabilities.csv"):
        member = _member(session, row["name"])
        if member is None:
            continue
        day = _date(row["date"])
        existing = session.scalar(
            select(Unavailability).where(
                Unavailability.member_id == member.id, Unavailability.date == day
            )
        )
        if existing is None:
            session.add(Unavailability(member_id=member.id, date=day))
            report["unavailabilities"] += 1

    custom_rows = _read(source / "custom_demands.csv")
    for row in custom_rows:
        day = _date(row.get("date") or row.get("data") or "")
        event = events.get(day)
        if not event:
            continue
        role = _role(session, row["role"])
        existing = session.scalar(
            select(CustomDemand).where(
                CustomDemand.event_id == event.id, CustomDemand.role_id == role.id
            )
        )
        if existing is None:
            session.add(
                CustomDemand(
                    event_id=event.id,
                    role_id=role.id,
                    min_qty=int(row["min_qty"]),
                    max_qty=int(row["max_qty"]),
                    note=row.get("note") or None,
                )
            )
            report["custom_demands"] += 1

    session.flush()
    for template in templates.values():
        session.expire(template, ["rules"])
    session.expire(period, ["events"])
    demands = build_demands(session, period.id)
    assignments = sync_assignments(session, period.id, demands)
    session.flush()

    history_rows = _read(source / "history.csv")
    if not history_rows:
        history_rows = _read(out_dir / "schedule_solution.csv")
    for row in history_rows:
        if not row.get("member_name") or not row.get("date"):
            continue
        member = _member(session, row["member_name"])
        if member is None:
            continue
        try:
            day = _date(row["date"])
        except ValueError:
            continue
        match = None
        for slot in demands.slots:
            if slot.date != day:
                continue
            role_label = str(row.get("role", "")).strip()
            base = role_label.rsplit(" ", 1)[0] if role_label[-1:].isdigit() else role_label
            index = int(role_label.rsplit(" ", 1)[1]) if role_label[-1:].isdigit() else 1
            if slot.role_name == base and slot.slot_index == index:
                match = slot
                break
        if match is None:
            continue
        key = (match.event_id, match.role_id, match.slot_index)
        assignment = assignments.get(key)
        if assignment and assignment.member_id is None:
            assignment.member_id = member.id
            assignment.source = "import"
            report["assignments"] += 1

    session.flush()
    return report


def main() -> None:
    parser = argparse.ArgumentParser(description="Importa os CSVs legados uma vez.")
    parser.add_argument("--source", default=str(PROJECT_ROOT / "data"))
    parser.add_argument("--out", default=str(PROJECT_ROOT / "out"))
    args = parser.parse_args()
    Base.metadata.create_all(get_engine())
    if database_path().exists():
        try:
            backup("pre-import")
        except Exception:
            pass
    with session_scope() as session:
        report = import_legacy(session, Path(args.source), Path(args.out))
    print(report)
    print("Importação concluída. Os CSVs originais não foram alterados.")


if __name__ == "__main__":
    main()
