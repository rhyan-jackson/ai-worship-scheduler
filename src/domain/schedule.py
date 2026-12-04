from __future__ import annotations

from dataclasses import dataclass, field
from datetime import date


@dataclass(frozen=True)
class MemberInput:
    id: int
    name: str
    role_ids: frozenset[int]
    max_shifts: int
    color: str


@dataclass(frozen=True)
class Slot:
    event_id: int
    date: date
    role_id: int
    role_name: str
    slot_index: int
    mandatory: bool
    template_id: int | None
    event_order: int


@dataclass(frozen=True)
class DemandSet:
    slots: list[Slot]
    events: list[tuple[int, date]]  # (event_id, date) ordered


@dataclass
class Diagnostic:
    level: str  # error | warning | info
    code: str
    message: str
    event_id: int | None = None
    member_id: int | None = None
    role_id: int | None = None
    slot_index: int | None = None
    action: str | None = None


@dataclass
class SolveOutcome:
    status: str  # optimal | feasible | infeasible | error
    assignments: dict[tuple[int, int, int], int | None] = field(default_factory=dict)
    diagnostics: list[Diagnostic] = field(default_factory=list)
    continuity_warnings: list[dict] = field(default_factory=list)
    elapsed_ms: int = 0
    objective: int | None = None
