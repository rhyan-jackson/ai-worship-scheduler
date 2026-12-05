from __future__ import annotations

from datetime import date, datetime

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    pass


class Role(Base):
    __tablename__ = "roles"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)

    members: Mapped[list[Member]] = relationship(secondary="member_roles", back_populates="roles")


class Member(Base):
    __tablename__ = "members"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    name_key: Mapped[str] = mapped_column(String(120), unique=True, nullable=False)
    color: Mapped[str] = mapped_column(String(7), nullable=False)
    max_shifts: Mapped[int] = mapped_column(Integer, default=4, nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    roles: Mapped[list[Role]] = relationship(
        secondary="member_roles", back_populates="members", lazy="selectin"
    )
    unavailabilities: Mapped[list[Unavailability]] = relationship(
        back_populates="member", cascade="all, delete-orphan"
    )


class MemberRole(Base):
    __tablename__ = "member_roles"

    member_id: Mapped[int] = mapped_column(
        ForeignKey("members.id", ondelete="CASCADE"), primary_key=True
    )
    role_id: Mapped[int] = mapped_column(
        ForeignKey("roles.id", ondelete="CASCADE"), primary_key=True
    )


class Template(Base):
    __tablename__ = "templates"

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(80), unique=True, nullable=False)

    rules: Mapped[list[TemplateRule]] = relationship(
        back_populates="template", cascade="all, delete-orphan", lazy="selectin"
    )


class TemplateRule(Base):
    __tablename__ = "template_rules"
    __table_args__ = (UniqueConstraint("template_id", "role_id", name="uq_template_role"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    template_id: Mapped[int] = mapped_column(ForeignKey("templates.id", ondelete="CASCADE"))
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id", ondelete="RESTRICT"))
    min_qty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_qty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)

    template: Mapped[Template] = relationship(back_populates="rules")
    role: Mapped[Role] = relationship(lazy="joined")


class Period(Base):
    __tablename__ = "periods"

    id: Mapped[int] = mapped_column(primary_key=True)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(String(20), default="draft", nullable=False)
    full_participation: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    limit_days: Mapped[int] = mapped_column(Integer, default=30, nullable=False)
    continuity_weight: Mapped[str] = mapped_column(String(10), default="medium", nullable=False)
    recurrence: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    published_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, server_default=func.now())

    events: Mapped[list[Event]] = relationship(
        back_populates="period", cascade="all, delete-orphan", order_by="Event.date"
    )
    publication: Mapped[Publication | None] = relationship(
        back_populates="period", cascade="all, delete-orphan", uselist=False
    )


class Event(Base):
    __tablename__ = "events"
    __table_args__ = (UniqueConstraint("period_id", "date", name="uq_period_date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    period_id: Mapped[int] = mapped_column(ForeignKey("periods.id", ondelete="CASCADE"))
    date: Mapped[date] = mapped_column(Date, nullable=False)
    template_id: Mapped[int | None] = mapped_column(
        ForeignKey("templates.id", ondelete="RESTRICT"), nullable=True
    )
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    origin: Mapped[str] = mapped_column(String(20), default="recurrence", nullable=False)

    period: Mapped[Period] = relationship(back_populates="events")
    template: Mapped[Template] = relationship(lazy="joined")
    assignments: Mapped[list[Assignment]] = relationship(
        back_populates="event", cascade="all, delete-orphan"
    )
    custom_demands: Mapped[list[CustomDemand]] = relationship(
        back_populates="event", cascade="all, delete-orphan"
    )


class Unavailability(Base):
    __tablename__ = "unavailabilities"
    __table_args__ = (UniqueConstraint("member_id", "date", name="uq_member_date"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    member_id: Mapped[int] = mapped_column(ForeignKey("members.id", ondelete="CASCADE"))
    date: Mapped[date] = mapped_column(Date, nullable=False)
    reason: Mapped[str | None] = mapped_column(String(160), nullable=True)

    member: Mapped[Member] = relationship(back_populates="unavailabilities")


class CustomDemand(Base):
    __tablename__ = "custom_demands"
    __table_args__ = (UniqueConstraint("event_id", "role_id", name="uq_event_role"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id", ondelete="RESTRICT"))
    min_qty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    max_qty: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    note: Mapped[str | None] = mapped_column(String(200), nullable=True)

    event: Mapped[Event] = relationship(back_populates="custom_demands")
    role: Mapped[Role] = relationship(lazy="joined")


class Assignment(Base):
    __tablename__ = "assignments"
    __table_args__ = (
        UniqueConstraint("event_id", "role_id", "slot_index", name="uq_event_role_slot"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    event_id: Mapped[int] = mapped_column(ForeignKey("events.id", ondelete="CASCADE"))
    role_id: Mapped[int] = mapped_column(ForeignKey("roles.id", ondelete="RESTRICT"))
    slot_index: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    member_id: Mapped[int | None] = mapped_column(
        ForeignKey("members.id", ondelete="SET NULL"), nullable=True
    )
    source: Mapped[str] = mapped_column(String(20), default="solver", nullable=False)
    pinned: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    event: Mapped[Event] = relationship(back_populates="assignments")
    role: Mapped[Role] = relationship(lazy="joined")
    member: Mapped[Member | None] = relationship(lazy="joined")


class Publication(Base):
    __tablename__ = "publications"

    id: Mapped[int] = mapped_column(primary_key=True)
    period_id: Mapped[int] = mapped_column(
        ForeignKey("periods.id", ondelete="CASCADE"), unique=True, nullable=False
    )
    published_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    rendered_at: Mapped[datetime | None] = mapped_column(DateTime, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    pdf_path: Mapped[str | None] = mapped_column(String(500), nullable=True)
    png_path: Mapped[str | None] = mapped_column(String(500), nullable=True)

    period: Mapped[Period] = relationship(back_populates="publication")


class ActivityLog(Base):
    __tablename__ = "activity_log"

    id: Mapped[int] = mapped_column(primary_key=True)
    period_id: Mapped[int | None] = mapped_column(
        ForeignKey("periods.id", ondelete="SET NULL"), nullable=True
    )
    action: Mapped[str] = mapped_column(String(60), nullable=False)
    entity: Mapped[str | None] = mapped_column(String(60), nullable=True)
    detail_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)


class Setting(Base):
    __tablename__ = "settings"

    key: Mapped[str] = mapped_column(String(80), primary_key=True)
    value: Mapped[str] = mapped_column(Text, nullable=False)
