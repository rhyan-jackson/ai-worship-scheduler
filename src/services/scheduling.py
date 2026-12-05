from __future__ import annotations

import time
from datetime import date, timedelta

from ortools.sat.python import cp_model
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..db.models import Assignment, Event, Member, Period, Role, Template, Unavailability
from ..domain.schedule import Diagnostic, MemberInput, Slot, SolveOutcome
from .common import audit, member_color
from .periods import WINDOW_DAYS, build_demands, get_period, sync_assignments, touch_publication

CONTINUITY_SCALE = {"low": 4, "medium": 10, "high": 20}


def _eligible(member: MemberInput, slot: Slot, unavailable: set[tuple[int, date]]) -> bool:
    return slot.role_id in member.role_ids and (member.id, slot.date) not in unavailable


def _member_inputs(session: Session) -> list[MemberInput]:
    members = session.scalars(
        select(Member).where(Member.active.is_(True)).order_by(Member.id)
    ).all()
    return [
        MemberInput(
            id=member.id,
            name=member.name,
            role_ids=frozenset(role.id for role in member.roles),
            max_shifts=member.max_shifts,
            color=member.color or member_color(member.id),
        )
        for member in members
    ]


def _unavailabilities(session: Session, start: date, end: date) -> set[tuple[int, date]]:
    rows = session.scalars(
        select(Unavailability).where(Unavailability.date >= start, Unavailability.date <= end)
    ).all()
    return {(row.member_id, row.date) for row in rows}


def window_peak(dates: list[date], window: int = WINDOW_DAYS, *, day: date | None = None) -> int:
    """Largest number of assignments inside any `window`-day span.

    With `day`, only spans that contain that day are considered.
    """
    ordered = sorted(set(dates))
    if day is None:
        candidates = ordered
    else:
        candidates = {day} | {
            item for item in ordered if day - timedelta(days=window) <= item <= day
        }
    best = 0
    for start in candidates:
        end = start + timedelta(days=window)
        count = sum(1 for item in ordered if start <= item <= end)
        if count > best:
            best = count
    return best


def window_peak_at(dates: list[date], day: date, window: int = WINDOW_DAYS) -> int:
    """Largest count in a window of `window` days that contains `day`."""
    return window_peak(dates, window, day=day)


def published_history(
    session: Session, period: Period
) -> tuple[dict[int, list[date]], list[date], list[dict]]:
    """Return assignments from published periods before this one.

    Returns member dates, the last two published event dates, and the raw rows
    (date, member_id, event_id) used for continuity warnings.
    """
    rows = session.execute(
        select(Event.date, Assignment.member_id, Assignment.event_id)
        .join(Assignment, Assignment.event_id == Event.id)
        .join(Period, Period.id == Event.period_id)
        .where(
            Period.status == "published",
            Period.id != period.id,
            Event.date <= period.start_date - timedelta(days=1),
            Assignment.member_id.is_not(None),
        )
        .order_by(Event.date)
    ).all()
    history: dict[int, list[date]] = {}
    for event_date, member_id, _event_id in rows:
        history.setdefault(member_id, []).append(event_date)
    event_dates = sorted({row[0] for row in rows})
    prior_events = event_dates[-2:]
    raw = [{"date": row[0], "member_id": row[1], "event_id": row[2]} for row in rows]
    return history, prior_events, raw


def _precheck(
    members: list[MemberInput],
    slots: list[Slot],
    unavailable: set[tuple[int, date]],
    pinned: list[tuple[Slot, int]],
) -> list[Diagnostic]:
    diagnostics: list[Diagnostic] = []
    member_map = {member.id: member for member in members}
    for slot in slots:
        capable = [m for m in members if _eligible(m, slot, unavailable)]
        if not capable:
            diagnostics.append(
                Diagnostic(
                    level="error" if slot.mandatory else "warning",
                    code="no_eligible_member",
                    message=f"Nenhum membro disponível com o papel {slot.role_name} em "
                    f"{slot.date:%d/%m/%Y}.",
                    event_id=slot.event_id,
                    role_id=slot.role_id,
                    slot_index=slot.slot_index,
                    action="Ajuste indisponibilidades, papéis ou a demanda desta data.",
                )
            )
    for slot, member_id in pinned:
        member = member_map.get(member_id)
        if member is None:
            diagnostics.append(
                Diagnostic(
                    level="error",
                    code="pinned_missing",
                    message="Um pino aponta para um membro inativo ou inexistente.",
                    event_id=slot.event_id,
                    member_id=member_id,
                )
            )
        elif not _eligible(member, slot, unavailable):
            diagnostics.append(
                Diagnostic(
                    level="error",
                    code="pinned_ineligible",
                    message=f"{member.name} está fixado em {slot.date:%d/%m/%Y}, mas não pode assumir "
                    f"{slot.role_name} nessa data.",
                    event_id=slot.event_id,
                    member_id=member_id,
                    role_id=slot.role_id,
                    slot_index=slot.slot_index,
                    action="Remova o pino ou ajuste a indisponibilidade.",
                )
            )
    if not slots:
        diagnostics.append(
            Diagnostic(
                level="info",
                code="no_slots",
                message="O período não tem vagas. Gere as datas e revise os modelos.",
            )
        )
    return diagnostics


class _Model:
    def __init__(
        self,
        members: list[MemberInput],
        slots: list[Slot],
        unavailable: set[tuple[int, date]],
        history: dict[int, list[date]],
        prior_events: list[date],
        *,
        limit_days: int,
        full_participation: bool,
        continuity_weight: str,
        pinned: list[tuple[Slot, int]],
        enable_rolling: bool = True,
        enable_pins: bool = True,
        enable_full: bool = True,
    ) -> None:
        self.members = members
        self.slots = slots
        self.unavailable = unavailable
        self.history = history
        self.prior_events = prior_events
        self.limit_days = limit_days
        self.full_participation = full_participation and enable_full
        self.continuity_scale = CONTINUITY_SCALE.get(continuity_weight, 10)
        self.pinned = pinned if enable_pins else []
        self.enable_rolling = enable_rolling
        self.model = cp_model.CpModel()
        self.vars: dict[tuple[int, tuple[int, int, int]], cp_model.IntVar] = {}
        self.loads: dict[int, cp_model.IntVar] = {}

    def build(self) -> None:
        self._variables()
        self._slot_constraints()
        self._daily_constraints()
        if self.enable_rolling:
            self._rolling_constraints()
        self._pin_constraints()
        if self.full_participation:
            self._full_participation()
        self._objective()

    def _variables(self) -> None:
        for slot in self.slots:
            for member in self.members:
                if _eligible(member, slot, self.unavailable):
                    key = (member.id, (slot.event_id, slot.role_id, slot.slot_index))
                    self.vars[key] = self.model.NewBoolVar(
                        f"x_{member.id}_{slot.event_id}_{slot.role_id}_{slot.slot_index}"
                    )

    def _vars_for_slot(self, slot: Slot) -> list[cp_model.IntVar]:
        key = (slot.event_id, slot.role_id, slot.slot_index)
        return [var for (member_id, slot_key), var in self.vars.items() if slot_key == key]

    def _slot_constraints(self) -> None:
        for slot in self.slots:
            vars_for_slot = self._vars_for_slot(slot)
            if len(vars_for_slot) > 1:
                self.model.Add(sum(vars_for_slot) <= 1)
            if slot.mandatory:
                self.model.Add(sum(vars_for_slot) == 1)

    def _daily_constraints(self) -> None:
        by_member_date: dict[tuple[int, date], list[cp_model.IntVar]] = {}
        for (member_id, slot_key), var in self.vars.items():
            slot = next(s for s in self.slots if (s.event_id, s.role_id, s.slot_index) == slot_key)
            by_member_date.setdefault((member_id, slot.date), []).append(var)
        for vars_for_day in by_member_date.values():
            if len(vars_for_day) > 1:
                self.model.Add(sum(vars_for_day) <= 1)

    def _rolling_constraints(self) -> None:
        if not self.slots:
            return
        dates = {slot.date for slot in self.slots}
        floor = min(dates) - timedelta(days=self.limit_days) if dates else None
        history_dates = {
            day
            for days in self.history.values()
            for day in days
            if floor is None or day >= floor
        }
        candidates = dates | history_dates
        starts = {d - timedelta(days=self.limit_days) for d in candidates}
        starts |= candidates
        for member in self.members:
            for window_start in starts:
                window_end = window_start + timedelta(days=self.limit_days)
                current_vars = [
                    var
                    for (member_id, slot_key), var in self.vars.items()
                    if member_id == member.id
                    and window_start
                    <= next(
                        s.date
                        for s in self.slots
                        if (s.event_id, s.role_id, s.slot_index) == slot_key
                    )
                    <= window_end
                ]
                past = sum(
                    1
                    for past_date in self.history.get(member.id, [])
                    if window_start <= past_date <= window_end
                )
                if not current_vars and past == 0:
                    continue
                capacity = max(0, member.max_shifts - past)
                if current_vars:
                    self.model.Add(sum(current_vars) <= capacity)

    def _pin_constraints(self) -> None:
        for slot, member_id in self.pinned:
            key = (member_id, (slot.event_id, slot.role_id, slot.slot_index))
            var = self.vars.get(key)
            if var is not None:
                self.model.Add(var == 1)

    def _full_participation(self) -> None:
        for member in self.members:
            vars_for_member = [
                var for (member_id, _), var in self.vars.items() if member_id == member.id
            ]
            if vars_for_member:
                self.model.Add(sum(vars_for_member) >= 1)

    def _objective(self) -> None:
        upper = max(1, len(self.slots))
        terms: list[cp_model.LinearExpr] = []

        for member in self.members:
            vars_for_member = [
                var for (member_id, _), var in self.vars.items() if member_id == member.id
            ]
            load = self.model.NewIntVar(0, upper, f"load_{member.id}")
            self.model.Add(load == sum(vars_for_member))
            square = self.model.NewIntVar(0, upper * upper, f"sq_{member.id}")
            self.model.AddMultiplicationEquality(square, [load, load])
            self.loads[member.id] = load
            terms.append(square)

        terms.extend(self._continuity_terms())
        self.model.Minimize(sum(terms))

    def _assigned_on_date(self, member_id: int, day: date) -> cp_model.IntVar | None:
        vars_for_day = [
            var
            for (mid, slot_key), var in self.vars.items()
            if mid == member_id
            and any(
                s.date == day and (s.event_id, s.role_id, s.slot_index) == slot_key
                for s in self.slots
            )
        ]
        if not vars_for_day:
            return None
        if len(vars_for_day) == 1:
            return vars_for_day[0]
        assigned = self.model.NewBoolVar(f"assigned_{member_id}_{day.isoformat()}")
        self.model.AddMaxEquality(assigned, vars_for_day)
        return assigned

    def _continuity_terms(self) -> list[cp_model.LinearExpr]:
        timeline = sorted(set(self.prior_events) | {slot.date for slot in self.slots})
        terms: list[cp_model.LinearExpr] = []
        past_dates = set(self.prior_events)
        assigned_cache: dict[tuple[int, date], cp_model.IntVar | None] = {}

        def assigned(member_id: int, day: date):
            key = (member_id, day)
            if key not in assigned_cache:
                assigned_cache[key] = self._assigned_on_date(member_id, day)
            return assigned_cache[key]

        for member in self.members:
            for index, day in enumerate(timeline):
                for gap, factor in ((1, 1.0), (2, 0.5)):
                    later_index = index + gap
                    if later_index >= len(timeline):
                        continue
                    later = timeline[later_index]
                    first = day
                    if first in past_dates and later in past_dates:
                        continue
                    a = assigned(member.id, first)
                    b = assigned(member.id, later)
                    weight = int(self.continuity_scale * factor)
                    if weight <= 0:
                        continue
                    if first in past_dates:
                        # The past assignment is constant; only the current side matters.
                        member_had_past = any(d == first for d in self.history.get(member.id, []))
                        if member_had_past and b is not None:
                            terms.append(weight * b)
                        continue
                    if later in past_dates:
                        member_had_past = any(d == later for d in self.history.get(member.id, []))
                        if member_had_past and a is not None:
                            terms.append(weight * a)
                        continue
                    if a is None or b is None:
                        continue
                    both = self.model.NewBoolVar(f"both_{member.id}_{first}_{later}")
                    self.model.AddBoolAnd([a, b]).OnlyEnforceIf(both)
                    self.model.AddBoolOr([a.Not(), b.Not()]).OnlyEnforceIf(both.Not())
                    terms.append(weight * both)
        return terms

    def solve(
        self, *, time_limit: float = 20.0
    ) -> tuple[str, dict[tuple[int, int, int], int | None], int | None]:
        solver = cp_model.CpSolver()
        solver.parameters.max_time_in_seconds = time_limit
        solver.parameters.num_search_workers = 8
        status = solver.Solve(self.model)
        if status not in (cp_model.OPTIMAL, cp_model.FEASIBLE):
            return ("infeasible" if status == cp_model.INFEASIBLE else "error", {}, None)
        result: dict[tuple[int, int, int], int | None] = {
            (slot.event_id, slot.role_id, slot.slot_index): None for slot in self.slots
        }
        for (member_id, slot_key), var in self.vars.items():
            if solver.Value(var) == 1:
                result[slot_key] = member_id
        objective = (
            int(solver.ObjectiveValue())
            if status == cp_model.OPTIMAL
            else int(solver.ObjectiveValue())
        )
        return ("optimal" if status == cp_model.OPTIMAL else "feasible", result, objective)


def _continuity_warnings(
    members: list[MemberInput],
    slots: list[Slot],
    assignments: dict[tuple[int, int, int], int | None],
    history: dict[int, list[date]],
    prior_events: list[date],
) -> list[dict]:
    member_map = {member.id: member for member in members}
    current_dates = sorted({slot.date for slot in slots})
    timeline = sorted(set(prior_events) | set(current_dates))
    by_date: dict[date, set[int]] = {day: set() for day in timeline}
    if prior_events:
        for member_id, dates in history.items():
            for day in dates:
                if day in by_date:
                    by_date[day].add(member_id)
    for slot in slots:
        member_id = assignments.get((slot.event_id, slot.role_id, slot.slot_index))
        if member_id:
            by_date[slot.date].add(member_id)
    warnings = []
    for index, day in enumerate(timeline):
        for gap in (1, 2):
            later_index = index + gap
            if later_index >= len(timeline):
                continue
            later = timeline[later_index]
            for member_id in by_date[day] & by_date[later]:
                if member_id not in member_map:
                    continue
                warnings.append(
                    {
                        "member_id": member_id,
                        "member": member_map[member_id].name,
                        "color": member_map[member_id].color,
                        "first_date": day.isoformat(),
                        "second_date": later.isoformat(),
                        "distance": gap,
                        "severity": "high" if gap == 1 else "medium",
                    }
                )
    warnings.sort(key=lambda item: (item["first_date"], item["second_date"]))
    return warnings


def solve_period(session: Session, period_id: int, *, time_limit: float = 20.0) -> SolveOutcome:
    started = time.perf_counter()
    period = get_period(session, period_id)
    demands = build_demands(session, period_id)
    assignments = sync_assignments(session, period_id, demands)
    members = _member_inputs(session)
    unavailable = _unavailabilities(session, period.start_date, period.end_date)
    history, prior_events, _raw = published_history(session, period)
    pinned: list[tuple[Slot, int]] = []
    for slot in demands.slots:
        row = assignments[(slot.event_id, slot.role_id, slot.slot_index)]
        if row.pinned and row.member_id:
            pinned.append((slot, row.member_id))

    diagnostics = _precheck(members, demands.slots, unavailable, pinned)
    hard_errors = [item for item in diagnostics if item.level == "error"]
    if hard_errors:
        outcome = SolveOutcome(
            status="infeasible",
            diagnostics=diagnostics,
            elapsed_ms=int((time.perf_counter() - started) * 1000),
        )
        _save_activity(session, period_id, outcome)
        return outcome

    model = _Model(
        members,
        demands.slots,
        unavailable,
        history,
        prior_events,
        limit_days=WINDOW_DAYS,
        full_participation=period.full_participation,
        continuity_weight=period.continuity_weight,
        pinned=pinned,
    )
    model.build()
    status, result, objective = model.solve(time_limit=time_limit)
    if status in {"infeasible", "error"}:
        diagnostics.extend(
            _relaxation_diagnostics(
                members,
                demands.slots,
                unavailable,
                history,
                prior_events,
                period,
                pinned,
            )
        )
        if not any(item.level == "error" for item in diagnostics):
            diagnostics.append(
                Diagnostic(
                    level="error",
                    code="infeasible",
                    message="Não foi possível encontrar uma escala com as regras atuais.",
                    action="Revise indisponibilidades, limites e participação total.",
                )
            )
    else:
        for slot in demands.slots:
            row = assignments[(slot.event_id, slot.role_id, slot.slot_index)]
            member_id = result.get((slot.event_id, slot.role_id, slot.slot_index))
            if row.pinned and row.member_id:
                continue
            row.member_id = member_id
            row.source = "solver"
        missing = [
            slot
            for slot in demands.slots
            if slot.mandatory and result.get((slot.event_id, slot.role_id, slot.slot_index)) is None
        ]
        for slot in missing:
            diagnostics.append(
                Diagnostic(
                    level="error",
                    code="open_mandatory",
                    message=f"Vaga obrigatória aberta em {slot.date:%d/%m/%Y} · {slot.role_name} {slot.slot_index}.",
                    event_id=slot.event_id,
                    role_id=slot.role_id,
                    slot_index=slot.slot_index,
                )
            )
        warnings = _continuity_warnings(members, demands.slots, result, history, prior_events)
        for warning in warnings[:20]:
            diagnostics.append(
                Diagnostic(
                    level="warning",
                    code="continuity",
                    message=f"{warning['member']} aparece em eventos próximos: "
                    f"{warning['first_date']} e {warning['second_date']}.",
                    member_id=warning["member_id"],
                    action="Escolha outra pessoa se houver alternativa com carga parecida.",
                )
            )
        outcome = SolveOutcome(
            status=status,
            assignments=result,
            diagnostics=diagnostics,
            continuity_warnings=warnings,
            elapsed_ms=int((time.perf_counter() - started) * 1000),
            objective=objective,
        )
        _save_activity(session, period_id, outcome)
        return outcome

    outcome = SolveOutcome(
        status=status,
        diagnostics=diagnostics,
        elapsed_ms=int((time.perf_counter() - started) * 1000),
    )
    _save_activity(session, period_id, outcome)
    return outcome


def _relaxation_diagnostics(
    members, slots, unavailable, history, prior_events, period, pinned
) -> list[Diagnostic]:
    diagnostics: list[Diagnostic] = []
    variants = [
        (
            "full_participation",
            "A participação total é impossível com as vagas atuais.",
            {"enable_full": False},
        ),
        (
            "rolling_window",
            "O limite de escalas por janela bloqueia a escala.",
            {"enable_rolling": False},
        ),
        ("pins", "Um pino impede uma combinação válida.", {"enable_pins": False}),
    ]
    for code, message, flags in variants:
        relaxed = _Model(
            members,
            slots,
            unavailable,
            history,
            prior_events,
            limit_days=WINDOW_DAYS,
            full_participation=period.full_participation,
            continuity_weight=period.continuity_weight,
            pinned=pinned,
            **flags,
        )
        relaxed.build()
        status, _, _ = relaxed.solve(time_limit=5.0)
        if status in {"optimal", "feasible"}:
            diagnostics.append(
                Diagnostic(
                    level="error",
                    code=code,
                    message=message,
                    action="Ajuste a configuração indicada e resolva de novo.",
                )
            )
    return diagnostics


def _save_activity(session: Session, period_id: int, outcome: SolveOutcome) -> None:
    audit(
        session,
        "schedule.solve",
        period_id=period_id,
        entity="schedule",
        detail={
            "status": outcome.status,
            "elapsed_ms": outcome.elapsed_ms,
            "open": sum(1 for item in outcome.diagnostics if item.code == "open_mandatory"),
        },
    )


def _validate_member_for_assignment(
    session: Session,
    assignment: Assignment,
    member: Member,
    *,
    ignore_ids: set[int],
) -> None:
    if not member.active:
        raise ValueError("Membro inválido ou inativo.")
    if not any(role.id == assignment.role_id for role in member.roles):
        raise ValueError(f"{member.name} não tem o papel {assignment.role.name}.")
    day = assignment.event.date
    unavailable = session.scalar(
        select(Unavailability).where(
            Unavailability.member_id == member.id, Unavailability.date == day
        )
    )
    if unavailable:
        raise ValueError(f"{member.name} está indisponível em {day:%d/%m/%Y}.")
    ignore = list(ignore_ids)
    same_day = session.scalars(
        select(Assignment)
        .join(Event, Assignment.event_id == Event.id)
        .join(Period, Event.period_id == Period.id)
        .where(
            Assignment.member_id == member.id,
            Assignment.id.notin_(ignore),
            Event.date == day,
            or_(Event.period_id == assignment.event.period_id, Period.status == "published"),
        )
    ).all()
    if same_day:
        raise ValueError(f"{member.name} já está escalado em {day:%d/%m/%Y}.")
    other_days = list(
        session.scalars(
            select(Event.date)
            .join(Assignment, Assignment.event_id == Event.id)
            .join(Period, Event.period_id == Period.id)
            .where(
                Assignment.member_id == member.id,
                Assignment.id.notin_(ignore),
                or_(
                    Event.period_id == assignment.event.period_id,
                    Period.status == "published",
                ),
            )
        )
    )
    if window_peak_at(other_days + [day], day) > member.max_shifts:
        raise ValueError(
            f"{member.name} já tem {member.max_shifts} escalas em 30 dias perto de "
            f"{day:%d/%m/%Y}."
        )


def save_manual_assignment(
    session: Session, assignment_id: int, *, member_id: int | None, pinned: bool | None = None
) -> Assignment:
    assignment = session.get(Assignment, assignment_id)
    if not assignment:
        raise ValueError("Vaga não encontrada.")
    if member_id is not None:
        member = session.get(Member, member_id)
        if not member:
            raise ValueError("Membro inválido ou inativo.")
        _validate_member_for_assignment(session, assignment, member, ignore_ids={assignment.id})
    assignment.member_id = member_id
    assignment.source = "manual"
    if pinned is not None:
        assignment.pinned = pinned
    if assignment.pinned and not assignment.member_id:
        raise ValueError("Escolha uma pessoa antes de fixar a vaga.")
    touch_publication(session, assignment.event.period)
    audit(
        session,
        "assignment.update",
        period_id=assignment.event.period_id,
        entity="assignment",
        detail={"id": assignment.id, "member_id": member_id, "pinned": assignment.pinned},
    )
    return assignment


def move_manual_assignment(
    session: Session, from_id: int, to_id: int
) -> list[Assignment]:
    source = session.get(Assignment, from_id)
    target = session.get(Assignment, to_id)
    if not source or not target:
        raise ValueError("Vaga não encontrada.")
    if source.id == target.id:
        return [source]
    if not source.member_id:
        raise ValueError("A vaga de origem está vazia.")
    source_member = session.get(Member, source.member_id)
    target_member = session.get(Member, target.member_id) if target.member_id else None
    if not source_member:
        raise ValueError("Membro inválido ou inativo.")
    ignore_ids = {source.id, target.id}
    _validate_member_for_assignment(session, target, source_member, ignore_ids=ignore_ids)
    if target_member:
        _validate_member_for_assignment(session, source, target_member, ignore_ids=ignore_ids)
    source.member_id = target_member.id if target_member else None
    target.member_id = source_member.id
    source.source = "manual"
    target.source = "manual"
    source.pinned = False
    target.pinned = False
    touch_publication(session, source.event.period)
    audit(
        session,
        "assignment.move",
        period_id=source.event.period_id,
        entity="assignment",
        detail={"from_id": source.id, "to_id": target.id},
    )
    return [source, target]


def set_pinned(session: Session, assignment_id: int, pinned: bool) -> Assignment:
    assignment = session.get(Assignment, assignment_id)
    if not assignment:
        raise ValueError("Vaga não encontrada.")
    if pinned and not assignment.member_id:
        raise ValueError("Escolha uma pessoa antes de fixar a vaga.")
    assignment.pinned = pinned
    touch_publication(session, assignment.event.period)
    audit(
        session,
        "assignment.pin",
        period_id=assignment.event.period_id,
        entity="assignment",
        detail={"id": assignment.id, "pinned": pinned},
    )
    return assignment


def schedule_overview(session: Session, period_id: int) -> dict:
    from .periods import period_detail

    detail = period_detail(session, period_id)
    period = get_period(session, period_id)
    unavail = _unavailabilities(session, period.start_date, period.end_date)
    member_rows = session.scalars(select(Member).order_by(Member.name)).all()
    history, prior_events, raw = published_history(session, period)
    last_published: dict[int, date] = {}
    for row in raw:
        current = last_published.get(row["member_id"])
        if current is None or row["date"] > current:
            last_published[row["member_id"]] = row["date"]
    boundary_members = sorted(
        {row["member_id"] for row in raw if prior_events and row["date"] == prior_events[-1]}
    )
    history_rows = session.execute(
        select(Assignment.member_id, Event.date, Role.name, Template.name, Event.name)
        .join(Event, Assignment.event_id == Event.id)
        .join(Period, Event.period_id == Period.id)
        .join(Role, Assignment.role_id == Role.id)
        .outerjoin(Template, Event.template_id == Template.id)
        .where(Period.status == "published", Assignment.member_id.is_not(None))
        .order_by(Event.date.desc())
    ).all()
    member_history: dict[int, list[dict]] = {}
    for member_id, day, role_name, template_name, event_name in history_rows:
        bucket = member_history.setdefault(member_id, [])
        if len(bucket) < 8:
            bucket.append(
                {
                    "date": day.isoformat(),
                    "role": role_name,
                    "template": template_name or event_name or "Culto",
                }
            )
    loads = {member.id: 0 for member in member_rows}
    conflicts: list[dict] = []
    day_members: dict[date, dict[int, list[int]]] = {}
    for event in detail["events"]:
        day = date.fromisoformat(event["date"])
        for slot in event["slots"]:
            member_id = slot["member_id"]
            if not member_id:
                continue
            loads[member_id] = loads.get(member_id, 0) + 1
            day_members.setdefault(day, {}).setdefault(member_id, []).append(slot["id"])
            member = next((m for m in member_rows if m.id == member_id), None)
            if member and (member_id, day) in unavail:
                conflicts.append(
                    {
                        "type": "unavailable",
                        "assignment_id": slot["id"],
                        "event_id": event["id"],
                        "member_id": member_id,
                        "message": f"{member.name} está indisponível em {day:%d/%m/%Y}.",
                    }
                )
            if member and not any(role.id == slot["role_id"] for role in member.roles):
                conflicts.append(
                    {
                        "type": "no_role",
                        "assignment_id": slot["id"],
                        "event_id": event["id"],
                        "member_id": member_id,
                        "message": f"{member.name} não tem o papel {slot['role']}.",
                    }
                )
    for day, members_on_day in day_members.items():
        for member_id, assignment_ids in members_on_day.items():
            if len(assignment_ids) > 1:
                conflicts.append(
                    {
                        "type": "double_booking",
                        "assignment_id": assignment_ids[1],
                        "event_id": None,
                        "member_id": member_id,
                        "message": f"Membro escalado mais de uma vez em {day:%d/%m/%Y}.",
                    }
                )
    for event in detail["events"]:
        for slot in event["slots"]:
            if slot["mandatory"] and not slot["member_id"]:
                conflicts.append(
                    {
                        "type": "open_mandatory",
                        "assignment_id": slot["id"],
                        "event_id": event["id"],
                        "member_id": None,
                        "role_id": slot["role_id"],
                        "slot_index": slot["slot_index"],
                        "message": f"Vaga obrigatória aberta em {slot['role']} {slot['slot_index']}.",
                    }
                )
    floor = period.start_date - timedelta(days=WINDOW_DAYS)
    window_loads = {}
    for member in member_rows:
        current_days = [
            day for day, members_on_day in day_members.items() if member.id in members_on_day
        ]
        recent = [day for day in history.get(member.id, []) if day >= floor]
        window_loads[member.id] = max(
            (window_peak_at(current_days + recent, day, WINDOW_DAYS) for day in current_days),
            default=0,
        )
    for member in member_rows:
        if window_loads.get(member.id, 0) > member.max_shifts:
            conflicts.append(
                {
                    "type": "over_limit",
                    "assignment_id": None,
                    "event_id": None,
                    "member_id": member.id,
                    "message": (
                        f"{member.name} passou do limite "
                        f"({window_loads[member.id]}/{member.max_shifts} em 30 dias)."
                    ),
                }
            )
    detail["loads"] = loads
    detail["window_loads"] = window_loads
    detail["conflicts"] = conflicts
    detail["last_published"] = {
        str(member_id): value.isoformat() for member_id, value in last_published.items()
    }
    detail["boundary_members"] = boundary_members
    detail["member_history"] = member_history
    detail["unavailabilities"] = [
        {"member_id": member_id, "date": day.isoformat()}
        for member_id, day in sorted(unavail, key=lambda item: (item[1], item[0]))
    ]
    detail["members"] = [
        {
            "id": member.id,
            "name": member.name,
            "name_key": member.name_key,
            "color": member.color,
            "max_shifts": member.max_shifts,
            "active": member.active,
            "load": loads.get(member.id, 0),
            "window_load": window_loads.get(member.id, 0),
            "roles": [{"id": role.id, "name": role.name} for role in member.roles],
        }
        for member in member_rows
    ]
    return detail
