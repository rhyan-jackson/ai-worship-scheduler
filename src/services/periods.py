from __future__ import annotations

import json
from datetime import date, timedelta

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
    Unavailability,
)
from ..domain.schedule import DemandSet, Slot
from .common import audit, get_setting, now_utc

WEEKDAYS = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"]
WINDOW_DAYS = 30
_UNSET = object()


def derive_recurrence(period: Period) -> dict[int, int]:
    """Most common template per weekday among recurring events."""
    counts: dict[tuple[int, int], int] = {}
    for event in period.events:
        if event.origin == "recurrence" and event.template_id:
            key = (event.date.weekday(), event.template_id)
            counts[key] = counts.get(key, 0) + 1
    best: dict[int, tuple[int, int]] = {}
    for (weekday, template_id), count in counts.items():
        if weekday not in best or count > best[weekday][1]:
            best[weekday] = (template_id, count)
    return {weekday: template_id for weekday, (template_id, _) in best.items()}


def recurrence_map(period: Period) -> dict[int, int]:
    try:
        raw = json.loads(period.recurrence or "{}")
    except ValueError:
        return {}
    result: dict[int, int] = {}
    for key, value in raw.items():
        try:
            weekday = int(key)
            template_id = int(value)
        except (TypeError, ValueError):
            continue
        if 0 <= weekday <= 6 and template_id:
            result[weekday] = template_id
    return result


def period_to_dict(period: Period, *, filled: int = 0, total: int = 0) -> dict:
    publication = period.publication
    return {
        "id": period.id,
        "label": period.label,
        "start_date": period.start_date.isoformat(),
        "end_date": period.end_date.isoformat(),
        "status": period.status,
        "full_participation": period.full_participation,
        "limit_days": period.limit_days,
        "continuity_weight": period.continuity_weight,
        "recurrence": recurrence_map(period),
        "published_at": period.published_at.isoformat() if period.published_at else None,
        "updated_at": publication.updated_at.isoformat() if publication else None,
        "notes": publication.notes if publication else None,
        "event_count": len(period.events),
        "filled": filled,
        "total": total,
    }


def get_period(session: Session, period_id: int) -> Period:
    period = session.get(Period, period_id)
    if not period:
        raise ValueError("Período não encontrado.")
    return period


def _validate_range(start: date, end: date) -> None:
    if end < start:
        raise ValueError("A data final precisa ser igual ou posterior à inicial.")


def _assert_no_published_overlap(
    session: Session, start: date, end: date, *, exclude_id: int | None = None
) -> None:
    query = select(Period).where(
        Period.status == "published",
        Period.start_date <= end,
        Period.end_date >= start,
    )
    if exclude_id is not None:
        query = query.where(Period.id != exclude_id)
    conflict = session.scalar(query)
    if conflict:
        raise ValueError(
            f"O intervalo se sobrepõe ao período publicado “{conflict.label}” "
            f"({conflict.start_date:%d/%m/%Y} a {conflict.end_date:%d/%m/%Y}). "
            f"Ajuste o início para {conflict.end_date + timedelta(days=1):%d/%m/%Y} ou depois, "
            f"ou o fim para {conflict.start_date - timedelta(days=1):%d/%m/%Y} ou antes."
        )


def list_periods(session: Session) -> list[dict]:
    periods = session.scalars(select(Period).order_by(Period.start_date.desc())).all()
    result = []
    for period in periods:
        demands = build_demands(session, period.id)
        wanted = {(slot.event_id, slot.role_id, slot.slot_index) for slot in demands.slots}
        assignments = session.scalars(
            select(Assignment).join(Event).where(Event.period_id == period.id)
        ).all()
        filled = sum(
            1
            for row in assignments
            if row.member_id and (row.event_id, row.role_id, row.slot_index) in wanted
        )
        result.append(period_to_dict(period, filled=filled, total=len(wanted)))
    return result


def create_period(
    session: Session,
    *,
    label: str,
    start_date: date,
    end_date: date,
    full_participation: bool | None = None,
    limit_days: int | None = None,
    continuity_weight: str | None = None,
) -> Period:
    label = label.strip()
    if not label:
        raise ValueError("O rótulo do período é obrigatório.")
    _validate_range(start_date, end_date)
    open_period = session.scalar(select(Period).where(Period.status != "published"))
    if open_period:
        raise ValueError(
            f"O período “{open_period.label}” ainda está em preparação. "
            "Conclua ou exclua antes de criar outro."
        )
    defaults_full = get_setting(session, "default_full_participation") == "true"
    defaults_weight = get_setting(session, "default_continuity_weight") or "medium"
    weight = continuity_weight or defaults_weight
    if weight not in {"low", "medium", "high"}:
        raise ValueError("Peso de continuidade inválido.")
    period = Period(
        label=label,
        start_date=start_date,
        end_date=end_date,
        status="draft",
        full_participation=defaults_full if full_participation is None else full_participation,
        limit_days=WINDOW_DAYS,
        continuity_weight=weight,
        recurrence="{}",
    )
    session.add(period)
    session.flush()
    audit(session, "period.create", period_id=period.id, entity="period", detail={"label": label})
    return period


def update_period(session: Session, period_id: int, **fields) -> Period:
    period = get_period(session, period_id)
    start = fields.get("start_date") or period.start_date
    end = fields.get("end_date") or period.end_date
    _validate_range(start, end)
    if "label" in fields and fields["label"] is not None:
        label = str(fields["label"]).strip()
        if not label:
            raise ValueError("O rótulo do período é obrigatório.")
        period.label = label
    if fields.get("start_date") is not None:
        period.start_date = fields["start_date"]
    if fields.get("end_date") is not None:
        period.end_date = fields["end_date"]
    if fields.get("full_participation") is not None:
        period.full_participation = bool(fields["full_participation"])
    if fields.get("limit_days") is not None:
        period.limit_days = WINDOW_DAYS
    if fields.get("continuity_weight") is not None:
        if fields["continuity_weight"] not in {"low", "medium", "high"}:
            raise ValueError("Peso de continuidade inválido.")
        period.continuity_weight = fields["continuity_weight"]
    if period.status == "published":
        _assert_no_published_overlap(
            session, period.start_date, period.end_date, exclude_id=period.id
        )
        period.start_date = start
        period.end_date = end
        touch_publication(session, period)
    for event in period.events:
        if event.date < period.start_date or event.date > period.end_date:
            raise ValueError(
                f"A data {event.date:%d/%m/%Y} ficaria fora do novo intervalo. Remova-a antes."
            )
    audit(session, "period.update", period_id=period.id, entity="period", detail=fields)
    return period


def delete_period(session: Session, period_id: int) -> None:
    period = get_period(session, period_id)
    if period.status == "published":
        raise ValueError("Despublique o período antes de excluí-lo.")
    audit(
        session, "period.delete", entity="period", detail={"id": period_id, "label": period.label}
    )
    session.delete(period)


def _is_protected(session: Session, event: Event) -> bool:
    return bool(event.custom_demands) or any(
        assignment.pinned or assignment.source == "manual" for assignment in event.assignments
    )


def _desired_events(
    period: Period,
    recurrence: dict[int, int],
    extras: list[dict],
    template_ids: set[int] | None = None,
) -> dict[date, tuple[int | None, str | None, str]]:
    desired: dict[date, tuple[int | None, str | None, str]] = {}
    current = period.start_date
    while current <= period.end_date:
        template_id = recurrence.get(current.weekday())
        if template_id:
            desired[current] = (template_id, None, "recurrence")
        current += timedelta(days=1)
    seen_extras: set[date] = set()
    for extra in extras:
        day = extra["date"]
        if day in seen_extras:
            raise ValueError(f"A data avulsa {day:%d/%m/%Y} aparece mais de uma vez.")
        seen_extras.add(day)
        if day < period.start_date or day > period.end_date:
            raise ValueError(f"A data avulsa {day:%d/%m/%Y} precisa estar dentro do período.")
        name = (extra.get("name") or "").strip() or None
        template_id = extra.get("template_id")
        origin = extra.get("origin") or "extra"
        if origin not in {"extra", "kept"}:
            raise ValueError(f"Origem inválida na data de {day:%d/%m/%Y}.")
        if template_id is not None and template_ids is not None and template_id not in template_ids:
            raise ValueError(f"Modelo inválido na data avulsa {day:%d/%m/%Y}.")
        if not template_id and not name:
            raise ValueError(f"Dê um nome para a data avulsa de {day:%d/%m/%Y}.")
        desired[day] = (template_id, name, origin)
    return desired


def apply_draft(
    session: Session,
    period_id: int,
    *,
    label: str,
    start_date: date,
    end_date: date,
    full_participation: bool,
    continuity_weight: str,
    recurrence: dict[int, int],
    extras: list[dict],
) -> Period:
    """Save the whole period form in one transaction.

    Dates follow the recurrence plus the extra dates. A date that leaves the
    recurrence survives only when it carries a pin or a manual swap; those keep
    `origin="kept"` so the preview and the next save agree.
    """
    period = get_period(session, period_id)
    label = label.strip()
    if not label:
        raise ValueError("O rótulo do período é obrigatório.")
    _validate_range(start_date, end_date)
    if continuity_weight not in {"low", "medium", "high"}:
        raise ValueError("Peso de continuidade inválido.")
    template_ids = set(session.scalars(select(Template.id)).all())
    clean_recurrence: dict[int, int] = {}
    for key, value in (recurrence or {}).items():
        weekday = int(key)
        if not 0 <= weekday <= 6:
            raise ValueError("Dia da semana inválido na recorrência.")
        if not value:
            continue
        if int(value) not in template_ids:
            raise ValueError("Modelo inválido na recorrência.")
        clean_recurrence[weekday] = int(value)

    if period.status == "published":
        _assert_no_published_overlap(session, start_date, end_date, exclude_id=period.id)

    period.label = label
    period.start_date = start_date
    period.end_date = end_date
    period.full_participation = bool(full_participation)
    period.continuity_weight = continuity_weight
    period.limit_days = WINDOW_DAYS
    period.recurrence = json.dumps(
        {str(key): value for key, value in sorted(clean_recurrence.items())}
    )
    session.flush()

    desired = _desired_events(period, clean_recurrence, extras, template_ids)
    kept: set[date] = set()
    for event in list(period.events):
        target = desired.get(event.date)
        if target is not None:
            template_id, name, origin = target
            event.template_id = template_id
            event.name = name
            event.origin = origin
            kept.add(event.date)
            continue
        protected = _is_protected(session, event)
        if protected and period.start_date <= event.date <= period.end_date:
            event.origin = "kept"
            kept.add(event.date)
        elif protected:
            raise ValueError(
                f"A data {event.date:%d/%m/%Y} tem pino ou troca manual e ficaria fora do "
                "período. Remova o pino antes de mudar o intervalo."
            )
        else:
            session.delete(event)
    for day, (template_id, name, origin) in desired.items():
        if day in kept:
            continue
        session.add(
            Event(
                period_id=period.id,
                date=day,
                template_id=template_id,
                name=name,
                origin=origin,
            )
        )
    session.flush()
    session.expire(period, ["events"])
    demands = build_demands(session, period.id)
    sync_assignments(session, period.id, demands)
    if period.status == "published":
        touch_publication(session, period)
    audit(
        session,
        "period.apply",
        period_id=period.id,
        entity="period",
        detail={
            "label": label,
            "start_date": start_date,
            "end_date": end_date,
            "recurrence": clean_recurrence,
            "extras": [extra["date"] for extra in extras],
        },
    )
    return period


def generate_events(session: Session, period_id: int, weekdays: dict[int, int]) -> list[Event]:
    """Create one event for every matching weekday in the period.

    `weekdays` maps Python weekday (0=Monday) to template id. Existing dates are
    left untouched so templates and assignments survive a regeneration.
    """
    period = get_period(session, period_id)
    existing = {event.date for event in period.events}
    templates = {template.id: template for template in session.scalars(select(Template))}
    for template_id in weekdays.values():
        if int(template_id) not in templates:
            raise ValueError("Modelo inválido na recorrência.")
    created: list[Event] = []
    current = period.start_date
    while current <= period.end_date:
        template_id = weekdays.get(current.weekday())
        if template_id is not None and current not in existing:
            event = Event(period_id=period.id, date=current, template_id=int(template_id))
            session.add(event)
            created.append(event)
        current += timedelta(days=1)
    session.flush()
    session.expire(period, ["events"])
    audit(
        session,
        "period.generate",
        period_id=period.id,
        entity="event",
        detail={"created": len(created), "weekdays": {str(k): v for k, v in weekdays.items()}},
    )
    return created


def add_event(
    session: Session,
    period_id: int,
    day: date,
    template_id: int | None = None,
    name: str | None = None,
) -> Event:
    period = get_period(session, period_id)
    if day < period.start_date or day > period.end_date:
        raise ValueError("A data precisa estar dentro do período.")
    if session.scalar(select(Event).where(Event.period_id == period_id, Event.date == day)):
        raise ValueError(f"Já existe um evento em {day:%d/%m/%Y}.")
    if template_id is not None and not session.get(Template, template_id):
        raise ValueError("Modelo não encontrado.")
    clean_name = (name or "").strip() or None
    if template_id is None and not clean_name:
        raise ValueError("Dê um nome para a data avulsa.")
    event = Event(
        period_id=period_id,
        date=day,
        template_id=template_id,
        name=clean_name,
        origin="extra",
    )
    session.add(event)
    session.flush()
    audit(
        session,
        "event.create",
        period_id=period_id,
        entity="event",
        detail={"date": day.isoformat()},
    )
    return event


def update_event(
    session: Session,
    event_id: int,
    template_id: int | None = _UNSET,
    name: str | None = _UNSET,
) -> Event:
    event = session.get(Event, event_id)
    if not event:
        raise ValueError("Evento não encontrado.")
    if template_id is not _UNSET:
        if template_id is not None and not session.get(Template, template_id):
            raise ValueError("Modelo não encontrado.")
        event.template_id = template_id
    if name is not _UNSET:
        event.name = (name or "").strip() or None
    if not event.template_id and not event.name:
        raise ValueError(f"Dê um nome para a data de {event.date:%d/%m/%Y} ou escolha um modelo.")
    session.flush()
    session.expire(event, ["template"])
    demands = build_demands(session, event.period_id)
    sync_assignments(session, event.period_id, demands, strict=True)
    if event.period.status == "published":
        touch_publication(session, event.period)
    audit(
        session, "event.update", period_id=event.period_id, entity="event", detail={"id": event_id}
    )
    return event


def delete_event(session: Session, event_id: int) -> None:
    event = session.get(Event, event_id)
    if not event:
        return
    period = event.period
    period_id = event.period_id
    session.delete(event)
    session.flush()
    if period.status == "published":
        touch_publication(session, period)
    audit(session, "event.delete", period_id=period_id, entity="event", detail={"id": event_id})


def set_custom_demand(
    session: Session,
    event_id: int,
    role_id: int,
    min_qty: int,
    max_qty: int,
    note: str | None = None,
) -> CustomDemand | None:
    event = session.get(Event, event_id)
    if not event:
        raise ValueError("Evento não encontrado.")
    if not session.get(Role, role_id):
        raise ValueError("Papel não encontrado.")
    if min_qty < 0 or max_qty < 0 or max_qty < min_qty:
        raise ValueError("Demanda inválida: o máximo precisa ser maior ou igual ao mínimo.")
    row = session.scalar(
        select(CustomDemand).where(
            CustomDemand.event_id == event_id, CustomDemand.role_id == role_id
        )
    )
    if max_qty == 0:
        if row is None:
            row = CustomDemand(event_id=event_id, role_id=role_id, min_qty=0, max_qty=0, note=note)
            session.add(row)
        else:
            row.min_qty = 0
            row.max_qty = 0
            row.note = note
        session.flush()
        session.expire(event, ["custom_demands"])
        demands = build_demands(session, event.period_id)
        sync_assignments(session, event.period_id, demands, strict=True)
        touch_publication(session, event.period)
        audit(session, "demand.clear", period_id=event.period_id, entity="demand")
        return row
    if row:
        row.min_qty = min_qty
        row.max_qty = max_qty
        row.note = note
    else:
        row = CustomDemand(
            event_id=event_id,
            role_id=role_id,
            min_qty=min_qty,
            max_qty=max_qty,
            note=note,
        )
        session.add(row)
    session.flush()
    session.expire(event, ["custom_demands"])
    demands = build_demands(session, event.period_id)
    sync_assignments(session, event.period_id, demands, strict=True)
    touch_publication(session, event.period)
    audit(
        session,
        "demand.set",
        period_id=event.period_id,
        entity="demand",
        detail={"event_id": event_id},
    )
    return row


def build_demands(session: Session, period_id: int) -> DemandSet:
    period = get_period(session, period_id)
    events = sorted(period.events, key=lambda event: (event.date, event.id))
    slots: list[Slot] = []
    for order, event in enumerate(events):
        overrides = {row.role_id: row for row in event.custom_demands}
        rules = {rule.role_id: rule for rule in event.template.rules} if event.template else {}
        role_ids = set(rules) | set(overrides)
        role_names = {}
        for role_id in role_ids:
            row = overrides.get(role_id)
            if row is not None and row.max_qty == 0:
                continue
            if row is not None:
                min_qty, max_qty = row.min_qty, row.max_qty
                role_name = row.role.name
            else:
                rule = rules[role_id]
                min_qty, max_qty = rule.min_qty, rule.max_qty
                role_name = rule.role.name
            role_names[role_id] = role_name
            for index in range(1, max_qty + 1):
                slots.append(
                    Slot(
                        event_id=event.id,
                        date=event.date,
                        role_id=role_id,
                        role_name=role_name,
                        slot_index=index,
                        mandatory=index <= min_qty,
                        template_id=event.template_id,
                        event_order=order,
                    )
                )
    slots.sort(key=lambda slot: (slot.event_order, slot.role_name, slot.slot_index))
    return DemandSet(slots=slots, events=[(event.id, event.date) for event in events])


def sync_assignments(
    session: Session, period_id: int, demands: DemandSet, *, strict: bool = False
) -> dict[tuple[int, int, int], Assignment]:
    """Ensure one assignment row per demanded slot; drop rows for removed slots."""
    period = get_period(session, period_id)
    event_ids = [event.id for event in period.events]
    existing_rows = (
        session.scalars(select(Assignment).where(Assignment.event_id.in_(event_ids))).all()
        if event_ids
        else []
    )
    existing = {(row.event_id, row.role_id, row.slot_index): row for row in existing_rows}
    wanted = {(slot.event_id, slot.role_id, slot.slot_index) for slot in demands.slots}
    removed = [row for key, row in existing.items() if key not in wanted]
    if strict:
        blocked = [row for row in removed if row.member_id or row.pinned or row.source == "manual"]
        if blocked:
            names = {row.member.name for row in blocked if row.member is not None}
            who = ", ".join(sorted(names)) or "uma vaga fixada"
            raise ValueError(
                f"Reduzir a demanda removeria {len(blocked)} vaga(s) já preenchida(s): {who}. "
                "Remova essas pessoas antes de mudar a quantidade."
            )
    for row in removed:
        session.delete(row)
    result = {}
    for slot in demands.slots:
        key = (slot.event_id, slot.role_id, slot.slot_index)
        row = existing.get(key)
        if row is None:
            row = Assignment(
                event_id=slot.event_id,
                role_id=slot.role_id,
                slot_index=slot.slot_index,
                member_id=None,
                source="solver",
                pinned=False,
            )
            session.add(row)
        result[key] = row
    session.flush()
    return result


def touch_publication(session: Session, period: Period) -> None:
    publication = period.publication
    if publication:
        publication.updated_at = now_utc()


def period_detail(session: Session, period_id: int) -> dict:
    period = get_period(session, period_id)
    demands = build_demands(session, period_id)
    sync_assignments(session, period_id, demands)
    session.flush()
    events = []
    for event in sorted(period.events, key=lambda item: item.date):
        rows = sorted(
            session.scalars(select(Assignment).where(Assignment.event_id == event.id)).all(),
            key=lambda row: (row.role.name, row.slot_index),
        )
        slot_map = {(slot.event_id, slot.role_id, slot.slot_index): slot for slot in demands.slots}
        events.append(
            {
                "id": event.id,
                "date": event.date.isoformat(),
                "weekday": WEEKDAYS[event.date.weekday()],
                "template_id": event.template_id,
                "template": event.template.name if event.template else None,
                "name": event.name,
                "origin": event.origin,
                "custom_demands": [
                    {
                        "id": row.id,
                        "role_id": row.role_id,
                        "role": row.role.name,
                        "min_qty": row.min_qty,
                        "max_qty": row.max_qty,
                        "note": row.note,
                    }
                    for row in event.custom_demands
                ],
                "slots": [
                    {
                        "id": row.id,
                        "role_id": row.role_id,
                        "role": row.role.name,
                        "slot_index": row.slot_index,
                        "mandatory": slot_map.get(
                            (row.event_id, row.role_id, row.slot_index), None
                        ).mandatory
                        if (row.event_id, row.role_id, row.slot_index) in slot_map
                        else False,
                        "member_id": row.member_id,
                        "member": row.member.name if row.member else None,
                        "member_color": row.member.color if row.member else None,
                        "pinned": row.pinned,
                        "source": row.source,
                    }
                    for row in rows
                ],
            }
        )
    total = len(demands.slots)
    filled = sum(
        1
        for row in session.scalars(
            select(Assignment).where(Assignment.event_id.in_([event.id for event in period.events]))
        )
        if row.member_id
    )
    return {
        "period": period_to_dict(period, filled=filled, total=total),
        "events": events,
        "continuity": {
            "weight": period.continuity_weight,
            "previous_period": _previous_published(session, period),
        },
    }


def _previous_published(session: Session, period: Period) -> dict | None:
    previous = session.scalar(
        select(Period)
        .where(Period.status == "published", Period.end_date < period.start_date)
        .order_by(Period.end_date.desc())
    )
    if not previous:
        return None
    last_event = session.scalar(
        select(Event).where(Event.period_id == previous.id).order_by(Event.date.desc())
    )
    return {
        "id": previous.id,
        "label": previous.label,
        "end_date": previous.end_date.isoformat(),
        "last_event_date": last_event.date.isoformat() if last_event else None,
    }


def publish(session: Session, period_id: int, notes: str | None = None) -> Publication:
    period = get_period(session, period_id)
    _assert_no_published_overlap(session, period.start_date, period.end_date, exclude_id=period.id)
    demands = build_demands(session, period_id)
    sync_assignments(session, period_id, demands)
    if not period.events:
        raise ValueError("O período não tem datas. Defina a recorrência antes de publicar.")
    if not demands.slots:
        raise ValueError("O período não tem vagas. Defina os papéis das datas antes de publicar.")
    missing = [
        slot
        for slot in demands.slots
        if slot.mandatory
        and not session.scalar(
            select(Assignment).where(
                Assignment.event_id == slot.event_id,
                Assignment.role_id == slot.role_id,
                Assignment.slot_index == slot.slot_index,
                Assignment.member_id.is_not(None),
            )
        )
    ]
    if missing:
        first = missing[0]
        raise ValueError(
            f"Há {len(missing)} vaga(s) obrigatória(s) em aberto. "
            f"Comece por {first.date:%d/%m/%Y} · {first.role_name} {first.slot_index}."
        )
    violations = _publish_violations(session, period)
    if violations:
        raise ValueError("Publicação bloqueada: " + " ".join(violations[:4]))
    if period.publication:
        publication = period.publication
        if notes is not None:
            publication.notes = notes
    else:
        moment = now_utc()
        publication = Publication(
            period_id=period.id,
            published_at=moment,
            updated_at=moment,
            notes=notes,
        )
        session.add(publication)
        period.status = "published"
        period.published_at = publication.published_at
    session.flush()
    audit(
        session,
        "publication.publish",
        period_id=period.id,
        entity="publication",
        detail={"notes": notes},
    )
    return publication


def _publish_violations(session: Session, period: Period) -> list[str]:
    from .scheduling import published_history, window_peak_at

    violations: list[str] = []
    unavailable = {
        (row.member_id, row.date)
        for row in session.scalars(
            select(Unavailability).where(
                Unavailability.date >= period.start_date,
                Unavailability.date <= period.end_date,
            )
        )
    }
    seen: dict[tuple[int, object], int] = {}
    member_dates: dict[int, list[date]] = {}
    for event in period.events:
        for assignment in event.assignments:
            member = assignment.member
            if not member:
                continue
            label = f"{member.name} em {event.date:%d/%m/%Y}"
            if not member.active:
                violations.append(f"{label} está inativo.")
            if (member.id, event.date) in unavailable:
                violations.append(f"{label} está indisponível.")
            if not any(role.id == assignment.role_id for role in member.roles):
                violations.append(f"{label} não tem o papel {assignment.role.name}.")
            key = (member.id, event.date)
            if key in seen and seen[key] != assignment.id:
                violations.append(f"{label} aparece mais de uma vez no mesmo dia.")
            seen[key] = assignment.id
            member_dates.setdefault(member.id, []).append(event.date)
    history, _prior, _raw = published_history(session, period)
    floor = period.start_date - timedelta(days=WINDOW_DAYS)
    for member_id, dates in member_dates.items():
        member = session.get(Member, member_id)
        if not member:
            continue
        recent = [day for day in history.get(member_id, []) if day >= floor]
        peak = max(
            (window_peak_at(dates + recent, day, WINDOW_DAYS) for day in dates),
            default=0,
        )
        if peak > member.max_shifts:
            violations.append(
                f"{member.name} tem {peak} escalas em 30 dias, acima do limite de "
                f"{member.max_shifts}."
            )
    return violations


def unpublish(session: Session, period_id: int) -> None:
    period = get_period(session, period_id)
    publication = period.publication
    if not publication:
        return
    open_period = session.scalar(
        select(Period).where(Period.status != "published", Period.id != period.id)
    )
    if open_period:
        raise ValueError(
            f"O período “{open_period.label}” ainda está em preparação. "
            "Conclua ou exclua antes de despublicar."
        )
    session.delete(publication)
    period.status = "draft"
    period.published_at = None
    session.flush()
    session.expire(period, ["publication"])
    audit(session, "publication.unpublish", period_id=period.id, entity="publication")
