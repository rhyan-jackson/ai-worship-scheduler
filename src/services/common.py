from __future__ import annotations

import colorsys
import json
from datetime import UTC, date, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db.models import ActivityLog, Setting
from ..utils import get_key_fingerprint

DEFAULT_SETTINGS = {
    "church_name": "Igreja",
    "church_subtitle": "Escala de voluntários",
    "default_full_participation": "true",
    "default_limit_days": "30",
    "default_continuity_weight": "medium",
}

_GOLDEN_ANGLE = 137.508


def member_color(identifier: int) -> str:
    hue = (identifier * _GOLDEN_ANGLE) % 360
    r, g, b = colorsys.hsv_to_rgb(hue / 360, 0.28, 0.96)
    return f"#{int(r * 255):02X}{int(g * 255):02X}{int(b * 255):02X}"


def name_key(name: str) -> str:
    return get_key_fingerprint(name)


def now_utc() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def iso(value: date | datetime | None) -> str | None:
    if value is None:
        return None
    return value.isoformat()


def get_setting(session: Session, key: str) -> str:
    row = session.get(Setting, key)
    return row.value if row else DEFAULT_SETTINGS.get(key, "")


def get_settings(session: Session) -> dict[str, str]:
    values = dict(DEFAULT_SETTINGS)
    for row in session.scalars(select(Setting)):
        values[row.key] = row.value
    return values


def set_settings(session: Session, values: dict[str, str]) -> dict[str, str]:
    for key, value in values.items():
        row = session.get(Setting, key)
        if row:
            row.value = str(value)
        else:
            session.add(Setting(key=key, value=str(value)))
    session.flush()
    return get_settings(session)


def audit(
    session: Session,
    action: str,
    *,
    period_id: int | None = None,
    entity: str | None = None,
    detail: dict | None = None,
) -> None:
    session.add(
        ActivityLog(
            period_id=period_id,
            action=action,
            entity=entity,
            detail_json=json.dumps(detail, ensure_ascii=False) if detail else None,
            created_at=now_utc(),
        )
    )
