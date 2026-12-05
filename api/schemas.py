from __future__ import annotations

from datetime import date
from typing import Any

from pydantic import BaseModel, Field


class PeriodCreate(BaseModel):
    label: str
    start_date: date
    end_date: date
    full_participation: bool | None = None
    limit_days: int | None = Field(default=None, ge=0)
    continuity_weight: str | None = None


class EventExtra(BaseModel):
    date: date
    template_id: int | None = None
    name: str | None = None
    origin: str | None = None


class PeriodUpdate(BaseModel):
    label: str | None = None
    start_date: date | None = None
    end_date: date | None = None
    full_participation: bool | None = None
    limit_days: int | None = Field(default=None, ge=0)
    continuity_weight: str | None = None
    recurrence: dict[int, int] | None = None
    extras: list[EventExtra] | None = None


class EventCreate(BaseModel):
    date: date
    template_id: int | None = None
    name: str | None = None


class EventUpdate(BaseModel):
    template_id: int | None = None
    name: str | None = None


class CustomDemandBody(BaseModel):
    role_id: int
    min_qty: int = Field(ge=0)
    max_qty: int = Field(ge=0)
    note: str | None = None


class MemberCreate(BaseModel):
    name: str
    role_ids: list[int] = []
    max_shifts: int = Field(default=4, ge=0)
    active: bool = True
    color: str | None = None


class MemberUpdate(BaseModel):
    name: str | None = None
    role_ids: list[int] | None = None
    max_shifts: int | None = Field(default=None, ge=0)
    active: bool | None = None
    color: str | None = None


class RoleBody(BaseModel):
    name: str


class TemplateRuleBody(BaseModel):
    role_id: int
    min_qty: int = Field(ge=0)
    max_qty: int = Field(ge=0)


class TemplateBody(BaseModel):
    name: str
    rules: list[TemplateRuleBody] = []


class UnavailabilityBody(BaseModel):
    member_id: int
    date: date
    unavailable: bool = True
    reason: str | None = None


class AssignmentMoveBody(BaseModel):
    from_id: int
    to_id: int


class AssignmentBody(BaseModel):
    member_id: int | None = None
    pinned: bool | None = None


class PublishBody(BaseModel):
    notes: str | None = None


class SettingsBody(BaseModel):
    values: dict[str, Any]
