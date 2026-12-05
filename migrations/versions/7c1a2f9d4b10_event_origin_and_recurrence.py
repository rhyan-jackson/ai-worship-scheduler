"""event origin, free names and stored recurrence

Revision ID: 7c1a2f9d4b10
Revises: aba63039d54e
Create Date: 2026-12-04 19:10:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "7c1a2f9d4b10"
down_revision: str | None = "aba63039d54e"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    with op.batch_alter_table("periods") as batch:
        batch.add_column(sa.Column("recurrence", sa.Text(), nullable=False, server_default="{}"))
    with op.batch_alter_table("events") as batch:
        batch.add_column(sa.Column("name", sa.String(length=120), nullable=True))
        batch.add_column(
            sa.Column("origin", sa.String(length=20), nullable=False, server_default="recurrence")
        )
        batch.alter_column("template_id", existing_type=sa.Integer(), nullable=True)
    op.execute("update periods set limit_days = 30")
    _backfill_recurrence()


def _backfill_recurrence() -> None:
    """Derive the weekday recurrence for periods created before it existed."""
    import json
    from collections import Counter
    from datetime import date

    connection = op.get_bind()
    rows = connection.execute(
        sa.text(
            "select period_id, date, template_id from events "
            "where template_id is not null and origin = 'recurrence'"
        )
    ).fetchall()
    grouped: dict[int, dict[int, Counter]] = {}
    for period_id, raw_date, template_id in rows:
        day = date.fromisoformat(str(raw_date))
        grouped.setdefault(period_id, {}).setdefault(day.weekday(), Counter())[template_id] += 1
    for period_id, weekdays in grouped.items():
        payload = {
            str(weekday): counter.most_common(1)[0][0] for weekday, counter in weekdays.items()
        }
        connection.execute(
            sa.text("update periods set recurrence = :value where id = :id"),
            {"value": json.dumps(payload, sort_keys=True), "id": period_id},
        )


def downgrade() -> None:
    connection = op.get_bind()
    avulsas = connection.execute(
        sa.text("select count(*) from events where template_id is null")
    ).scalar()
    if avulsas:
        raise RuntimeError(
            f"Downgrade bloqueado: {avulsas} data(s) sem modelo seriam apagadas. "
            "Converta ou exclua essas datas antes de reverter."
        )
    with op.batch_alter_table("events") as batch:
        batch.alter_column("template_id", existing_type=sa.Integer(), nullable=False)
        batch.drop_column("origin")
        batch.drop_column("name")
    with op.batch_alter_table("periods") as batch:
        batch.drop_column("recurrence")
