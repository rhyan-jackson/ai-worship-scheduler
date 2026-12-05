from __future__ import annotations

import csv
import io
import json
import zipfile
from datetime import date
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db.models import (
    Assignment,
    CustomDemand,
    Event,
    Member,
    Period,
    Publication,
    Role,
    Template,
    TemplateRule,
    Unavailability,
)
from .common import audit, get_setting, name_key
from .periods import build_demands, derive_recurrence, get_period, recurrence_map

PROJECT_ROOT = Path(__file__).resolve().parents[2]

TABLE_NAMES = [
    "members",
    "roles",
    "templates",
    "template_rules",
    "unavailabilities",
    "periods",
    "events",
    "custom_demands",
    "assignments",
    "publications",
]

TABLE_FIELDS = {
    "members": ["id", "name", "name_key", "color", "max_shifts", "active", "roles"],
    "roles": ["id", "name"],
    "templates": ["id", "name"],
    "template_rules": ["id", "template", "role", "min_qty", "max_qty"],
    "unavailabilities": ["id", "member_id", "member_name", "date", "reason"],
    "periods": [
        "id",
        "label",
        "start_date",
        "end_date",
        "status",
        "full_participation",
        "limit_days",
        "continuity_weight",
        "recurrence",
    ],
    "events": ["id", "period_id", "date", "template", "name", "origin"],
    "custom_demands": ["id", "event_id", "role", "min_qty", "max_qty", "note"],
    "assignments": [
        "id",
        "event_id",
        "event_date",
        "role",
        "slot_index",
        "member_id",
        "member_name",
        "source",
        "pinned",
    ],
    "publications": [
        "period_id",
        "period_label",
        "published_at",
        "updated_at",
        "notes",
        "pdf_path",
        "png_path",
    ],
}

PUBLICATION_FIELDS = [
    "period_label",
    "start_date",
    "end_date",
    "event_date",
    "event_template",
    "event_name",
    "event_origin",
    "base_role",
    "role",
    "slot_index",
    "member_id",
    "member_name",
    "source",
    "pinned",
    "mandatory",
]


def _csv_bytes(fieldnames: list[str], rows: list[dict]) -> bytes:
    buffer = io.StringIO()
    writer = csv.DictWriter(buffer, fieldnames=fieldnames, extrasaction="ignore")
    writer.writeheader()
    for row in rows:
        writer.writerow(row)
    return buffer.getvalue().encode("utf-8-sig")


def export_table(session: Session, table: str) -> tuple[str, bytes]:
    if table not in TABLE_FIELDS:
        raise ValueError("Tabela desconhecida.")
    rows: list[dict] = []
    if table == "members":
        for member in session.scalars(select(Member).order_by(Member.id)):
            rows.append(
                {
                    "id": member.id,
                    "name": member.name,
                    "name_key": member.name_key,
                    "color": member.color,
                    "max_shifts": member.max_shifts,
                    "active": str(member.active).lower(),
                    "roles": ";".join(sorted(role.name for role in member.roles)),
                }
            )
    elif table == "roles":
        rows = [{"id": role.id, "name": role.name} for role in session.scalars(select(Role))]
    elif table == "templates":
        rows = [{"id": item.id, "name": item.name} for item in session.scalars(select(Template))]
    elif table == "template_rules":
        for rule in session.scalars(select(TemplateRule)):
            rows.append(
                {
                    "id": rule.id,
                    "template": rule.template.name,
                    "role": rule.role.name,
                    "min_qty": rule.min_qty,
                    "max_qty": rule.max_qty,
                }
            )
    elif table == "unavailabilities":
        for row in session.scalars(select(Unavailability)):
            rows.append(
                {
                    "id": row.id,
                    "member_id": row.member_id,
                    "member_name": row.member.name,
                    "date": row.date.isoformat(),
                    "reason": row.reason or "",
                }
            )
    elif table == "periods":
        for period in session.scalars(select(Period)):
            rows.append(
                {
                    "id": period.id,
                    "label": period.label,
                    "start_date": period.start_date.isoformat(),
                    "end_date": period.end_date.isoformat(),
                    "status": period.status,
                    "full_participation": str(period.full_participation).lower(),
                    "limit_days": period.limit_days,
                    "continuity_weight": period.continuity_weight,
                    "recurrence": period.recurrence or "{}",
                }
            )
    elif table == "events":
        for event in session.scalars(select(Event)):
            rows.append(
                {
                    "id": event.id,
                    "period_id": event.period_id,
                    "date": event.date.isoformat(),
                    "template": event.template.name if event.template else "",
                    "name": event.name or "",
                    "origin": event.origin,
                }
            )
    elif table == "custom_demands":
        for row in session.scalars(select(CustomDemand)):
            rows.append(
                {
                    "id": row.id,
                    "event_id": row.event_id,
                    "role": row.role.name,
                    "min_qty": row.min_qty,
                    "max_qty": row.max_qty,
                    "note": row.note or "",
                }
            )
    elif table == "assignments":
        for row in session.scalars(select(Assignment)):
            rows.append(
                {
                    "id": row.id,
                    "event_id": row.event_id,
                    "event_date": row.event.date.isoformat(),
                    "role": row.role.name,
                    "slot_index": row.slot_index,
                    "member_id": row.member_id or "",
                    "member_name": row.member.name if row.member else "",
                    "source": row.source,
                    "pinned": str(row.pinned).lower(),
                }
            )
    elif table == "publications":
        for row in session.scalars(select(Publication)):
            rows.append(
                {
                    "period_id": row.period_id,
                    "period_label": row.period.label,
                    "published_at": row.published_at.isoformat() if row.published_at else "",
                    "updated_at": row.updated_at.isoformat() if row.updated_at else "",
                    "notes": row.notes or "",
                    "pdf_path": row.pdf_path or "",
                    "png_path": row.png_path or "",
                }
            )
    return f"{table}.csv", _csv_bytes(TABLE_FIELDS[table], rows)


def export_publication(session: Session, period_id: int) -> tuple[str, bytes]:
    period = get_period(session, period_id)
    demands = build_demands(session, period_id)
    mandatory_map = {
        (slot.event_id, slot.role_id, slot.slot_index): slot.mandatory for slot in demands.slots
    }
    rows = []
    for event in sorted(period.events, key=lambda item: item.date):
        for assignment in sorted(
            event.assignments, key=lambda item: (item.role.name, item.slot_index)
        ):
            rows.append(
                {
                    "period_label": period.label,
                    "start_date": period.start_date.isoformat(),
                    "end_date": period.end_date.isoformat(),
                    "event_date": event.date.isoformat(),
                    "event_template": event.template.name if event.template else "",
                    "event_name": event.name or "",
                    "event_origin": event.origin,
                    "base_role": assignment.role.name,
                    "role": assignment.role.name,
                    "slot_index": assignment.slot_index,
                    "member_id": assignment.member_id or "",
                    "member_name": assignment.member.name if assignment.member else "",
                    "source": assignment.source,
                    "pinned": str(assignment.pinned).lower(),
                    "mandatory": str(
                        mandatory_map.get(
                            (assignment.event_id, assignment.role_id, assignment.slot_index), False
                        )
                    ).lower(),
                }
            )
    filename = f"publicacao-{period.start_date.isoformat()}-{period.end_date.isoformat()}.csv"
    return filename, _csv_bytes(PUBLICATION_FIELDS, rows)


def export_bundle(session: Session) -> tuple[str, bytes]:
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w", zipfile.ZIP_DEFLATED) as archive:
        for table in TABLE_NAMES:
            filename, content = export_table(session, table)
            archive.writestr(filename, content)
        settings = get_setting(session, "church_name")
        archive.writestr("LEIA-ME.txt", f"Backup CSV do app Escala.\nIgreja: {settings}\n")
    return "escala-csv.zip", buffer.getvalue()


def _parse(content: bytes) -> list[dict]:
    text = content.decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(text)))


def _natural_period(session: Session, label: str, start: date, end: date) -> Period | None:
    return session.scalar(
        select(Period).where(
            Period.label == label, Period.start_date == start, Period.end_date == end
        )
    )


def preview_publication(session: Session, content: bytes) -> dict:
    rows = _parse(content)
    if not rows:
        raise ValueError("O arquivo está vazio.")
    required = {
        "period_label",
        "start_date",
        "end_date",
        "event_date",
        "event_template",
        "role",
        "slot_index",
    }
    missing = required - set(rows[0])
    if missing:
        raise ValueError(f"Colunas obrigatórias ausentes: {', '.join(sorted(missing))}.")
    periods = set()
    dates = set()
    members = set()
    assignments = 0
    for row in rows:
        periods.add((row["period_label"], row["start_date"], row["end_date"]))
        dates.add((row["period_label"], row["event_date"]))
        if row.get("member_name"):
            members.add(row["member_name"])
        assignments += 1
    return {
        "kind": "publication",
        "rows": len(rows),
        "periods": len(periods),
        "events": len(dates),
        "members": len(members),
        "assignments": assignments,
        "period_labels": sorted({item[0] for item in periods}),
    }


def import_publication(session: Session, content: bytes) -> dict:
    rows = _parse(content)
    preview = preview_publication(session, content)
    created = {
        "periods": 0,
        "events": 0,
        "roles": 0,
        "templates": 0,
        "members": 0,
        "assignments": 0,
    }
    updated = {"assignments": 0}
    demand_shape: dict[tuple[int, int], dict[str, int]] = {}
    touched_periods: set[int] = set()
    for row in rows:
        label = row["period_label"].strip()
        start = date.fromisoformat(row["start_date"])
        end = date.fromisoformat(row["end_date"])
        period = _natural_period(session, label, start, end)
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
            created["periods"] += 1
        touched_periods.add(period.id)
        role = session.scalar(select(Role).where(Role.name == row["role"]))
        if role is None:
            role = Role(name=row["role"])
            session.add(role)
            session.flush()
            created["roles"] += 1
        template_name = (row.get("event_template") or "").strip()
        template = None
        if template_name:
            template = session.scalar(select(Template).where(Template.name == template_name))
            if template is None:
                template = Template(name=template_name)
                session.add(template)
                session.flush()
                created["templates"] += 1
        event_name = (row.get("event_name") or "").strip() or None
        event = session.scalar(
            select(Event).where(
                Event.period_id == period.id, Event.date == date.fromisoformat(row["event_date"])
            )
        )
        if event is None:
            event = Event(
                period_id=period.id,
                date=date.fromisoformat(row["event_date"]),
                template_id=template.id if template else None,
                name=event_name,
                origin=row.get("event_origin") or ("recurrence" if template else "extra"),
            )
            session.add(event)
            session.flush()
            created["events"] += 1
        member = None
        if row.get("member_id"):
            candidate = session.get(Member, int(row["member_id"]))
            if candidate and (
                not row.get("member_name") or candidate.name_key == name_key(row["member_name"])
            ):
                member = candidate
        if member is None and row.get("member_name"):
            member = session.scalar(
                select(Member).where(Member.name_key == name_key(row["member_name"]))
            )
        if member is None and row.get("member_name"):
            member = Member(
                name=row["member_name"],
                name_key=name_key(row["member_name"]),
                color="",
                max_shifts=4,
                active=True,
            )
            session.add(member)
            session.flush()
            from .common import member_color

            member.color = member_color(member.id)
            member.roles = [role]
            created["members"] += 1
        assignment = session.scalar(
            select(Assignment).where(
                Assignment.event_id == event.id,
                Assignment.role_id == role.id,
                Assignment.slot_index == int(row["slot_index"]),
            )
        )
        shape = demand_shape.setdefault((event.id, role.id), {"total": 0, "mandatory": 0})
        shape["total"] += 1
        if str(row.get("mandatory", "")).lower() in {"1", "true", "sim"}:
            shape["mandatory"] += 1
        if assignment is None:
            assignment = Assignment(
                event_id=event.id,
                role_id=role.id,
                slot_index=int(row["slot_index"]),
                member_id=member.id if member else None,
                source=row.get("source") or "import",
                pinned=str(row.get("pinned", "")).lower() in {"1", "true", "sim"},
            )
            session.add(assignment)
            created["assignments"] += 1
        else:
            assignment.member_id = member.id if member else None
            assignment.source = row.get("source") or "import"
            assignment.pinned = str(row.get("pinned", "")).lower() in {"1", "true", "sim"}
            updated["assignments"] += 1
    for (event_id, role_id), shape in demand_shape.items():
        existing = session.scalar(
            select(CustomDemand).where(
                CustomDemand.event_id == event_id, CustomDemand.role_id == role_id
            )
        )
        if existing:
            existing.min_qty = shape["mandatory"]
            existing.max_qty = shape["total"]
        else:
            session.add(
                CustomDemand(
                    event_id=event_id,
                    role_id=role_id,
                    min_qty=shape["mandatory"],
                    max_qty=shape["total"],
                )
            )
    session.flush()
    for period_id in touched_periods:
        period = session.get(Period, period_id)
        if period and not recurrence_map(period):
            period.recurrence = json.dumps(
                {str(day): template for day, template in sorted(derive_recurrence(period).items())}
            )
    audit(session, "csv.import_publication", entity="csv", detail={"rows": len(rows)})
    session.flush()
    return {"preview": preview, "created": created, "updated": updated}


def preview_table(session: Session, table: str, content: bytes) -> dict:
    if table not in TABLE_FIELDS:
        raise ValueError("Tabela desconhecida.")
    rows = _parse(content)
    missing = set(TABLE_FIELDS[table]) - set(rows[0]) if rows else set()
    return {
        "kind": "table",
        "table": table,
        "rows": len(rows),
        "columns": list(rows[0].keys()) if rows else [],
        "missing": sorted(missing),
        "sample": rows[:5],
    }


def import_table(session: Session, table: str, content: bytes) -> dict:
    if table not in TABLE_FIELDS:
        raise ValueError("Tabela desconhecida.")
    rows = _parse(content)
    created = updated = 0
    for row in rows:
        if table == "members":
            existing = session.scalar(
                select(Member).where(Member.name_key == name_key(row["name"]))
            )
            if existing:
                existing.name = row["name"].strip()
                existing.max_shifts = int(row.get("max_shifts") or 4)
                existing.active = str(row.get("active", "true")).lower() in {"1", "true", "sim"}
                if row.get("color"):
                    existing.color = row["color"]
                roles = []
                for name in filter(
                    None, [part.strip() for part in row.get("roles", "").split(";")]
                ):
                    role = session.scalar(select(Role).where(Role.name == name))
                    if role is None:
                        role = Role(name=name)
                        session.add(role)
                        session.flush()
                    roles.append(role)
                existing.roles = roles
                updated += 1
            else:
                from .common import member_color

                member = Member(
                    name=row["name"].strip(),
                    name_key=name_key(row["name"]),
                    color=row.get("color") or "",
                    max_shifts=int(row.get("max_shifts") or 4),
                    active=str(row.get("active", "true")).lower() in {"1", "true", "sim"},
                )
                session.add(member)
                session.flush()
                if not member.color:
                    member.color = member_color(member.id)
                roles = []
                for name in filter(
                    None, [part.strip() for part in row.get("roles", "").split(";")]
                ):
                    role = session.scalar(select(Role).where(Role.name == name))
                    if role is None:
                        role = Role(name=name)
                        session.add(role)
                        session.flush()
                    roles.append(role)
                member.roles = roles
                created += 1
        elif table == "roles":
            existing = session.scalar(select(Role).where(Role.name == row["name"].strip()))
            if existing:
                updated += 1
            else:
                session.add(Role(name=row["name"].strip()))
                created += 1
        elif table == "templates":
            existing = session.scalar(select(Template).where(Template.name == row["name"].strip()))
            if existing:
                updated += 1
            else:
                session.add(Template(name=row["name"].strip()))
                created += 1
        elif table == "template_rules":
            template = session.scalar(select(Template).where(Template.name == row["template"]))
            role = session.scalar(select(Role).where(Role.name == row["role"]))
            if not template or not role:
                continue
            rule = session.scalar(
                select(TemplateRule).where(
                    TemplateRule.template_id == template.id, TemplateRule.role_id == role.id
                )
            )
            if rule:
                rule.min_qty = int(row["min_qty"])
                rule.max_qty = int(row["max_qty"])
                updated += 1
            else:
                session.add(
                    TemplateRule(
                        template_id=template.id,
                        role_id=role.id,
                        min_qty=int(row["min_qty"]),
                        max_qty=int(row["max_qty"]),
                    )
                )
                created += 1
        elif table == "unavailabilities":
            member_id = row.get("member_id")
            member = session.get(Member, int(member_id)) if member_id else None
            if member is None and row.get("member_name"):
                member = session.scalar(
                    select(Member).where(Member.name_key == name_key(row["member_name"]))
                )
            if not member:
                continue
            day = date.fromisoformat(row["date"])
            existing = session.scalar(
                select(Unavailability).where(
                    Unavailability.member_id == member.id, Unavailability.date == day
                )
            )
            if existing:
                existing.reason = row.get("reason") or None
                updated += 1
            else:
                session.add(
                    Unavailability(member_id=member.id, date=day, reason=row.get("reason") or None)
                )
                created += 1
        elif table == "periods":
            label = row["label"].strip()
            start = date.fromisoformat(row["start_date"])
            end = date.fromisoformat(row["end_date"])
            existing = _natural_period(session, label, start, end)
            if existing:
                if row.get("recurrence"):
                    existing.recurrence = row["recurrence"]
                updated += 1
            else:
                session.add(
                    Period(
                        label=label,
                        start_date=start,
                        end_date=end,
                        status="draft",
                        full_participation=str(row.get("full_participation", "true")).lower()
                        in {"1", "true", "sim"},
                        limit_days=int(row.get("limit_days") or 30),
                        continuity_weight=row.get("continuity_weight") or "medium",
                        recurrence=row.get("recurrence") or "{}",
                    )
                )
                created += 1
        elif table == "events":
            period = session.get(Period, int(row["period_id"])) if row.get("period_id") else None
            template_name = (row.get("template") or "").strip()
            template = (
                session.scalar(select(Template).where(Template.name == template_name))
                if template_name
                else None
            )
            if not period or (template_name and not template):
                continue
            day = date.fromisoformat(row["date"])
            existing = session.scalar(
                select(Event).where(Event.period_id == period.id, Event.date == day)
            )
            if existing:
                existing.template_id = template.id if template else None
                existing.name = (row.get("name") or "").strip() or None
                existing.origin = row.get("origin") or existing.origin
                updated += 1
            else:
                session.add(
                    Event(
                        period_id=period.id,
                        date=day,
                        template_id=template.id if template else None,
                        name=(row.get("name") or "").strip() or None,
                        origin=row.get("origin") or ("recurrence" if template else "extra"),
                    )
                )
                created += 1
        elif table == "custom_demands":
            event = session.get(Event, int(row["event_id"])) if row.get("event_id") else None
            role = session.scalar(select(Role).where(Role.name == row["role"]))
            if not event or not role:
                continue
            existing = session.scalar(
                select(CustomDemand).where(
                    CustomDemand.event_id == event.id, CustomDemand.role_id == role.id
                )
            )
            if existing:
                existing.min_qty = int(row["min_qty"])
                existing.max_qty = int(row["max_qty"])
                existing.note = row.get("note") or None
                updated += 1
            else:
                session.add(
                    CustomDemand(
                        event_id=event.id,
                        role_id=role.id,
                        min_qty=int(row["min_qty"]),
                        max_qty=int(row["max_qty"]),
                        note=row.get("note") or None,
                    )
                )
                created += 1
        elif table == "assignments":
            event = session.get(Event, int(row["event_id"])) if row.get("event_id") else None
            role = session.scalar(select(Role).where(Role.name == row["role"]))
            if not event or not role:
                continue
            existing = session.scalar(
                select(Assignment).where(
                    Assignment.event_id == event.id,
                    Assignment.role_id == role.id,
                    Assignment.slot_index == int(row["slot_index"]),
                )
            )
            member = session.get(Member, int(row["member_id"])) if row.get("member_id") else None
            if existing:
                existing.member_id = member.id if member else None
                existing.pinned = str(row.get("pinned", "")).lower() in {"1", "true", "sim"}
                updated += 1
            else:
                session.add(
                    Assignment(
                        event_id=event.id,
                        role_id=role.id,
                        slot_index=int(row["slot_index"]),
                        member_id=member.id if member else None,
                        source=row.get("source") or "import",
                        pinned=str(row.get("pinned", "")).lower() in {"1", "true", "sim"},
                    )
                )
                created += 1
    if table == "events":
        session.flush()
        for period in session.scalars(select(Period)).all():
            if not recurrence_map(period):
                period.recurrence = json.dumps(
                    {str(day): template for day, template in sorted(derive_recurrence(period).items())}
                )
    audit(session, "csv.import_table", entity="csv", detail={"table": table, "rows": len(rows)})
    session.flush()
    return {"table": table, "rows": len(rows), "created": created, "updated": updated}


def export_to_disk(session: Session, content: bytes, filename: str) -> Path:
    out = Path(__import__("os").environ.get("APP_OUT_DIR", PROJECT_ROOT / "out"))
    directory = out / "exports" / "csv"
    directory.mkdir(parents=True, exist_ok=True)
    path = directory / filename
    path.write_bytes(content)
    return path
