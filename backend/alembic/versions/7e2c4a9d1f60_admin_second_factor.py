"""LAUNCH-001: administrators' second factor.

Revision ID: 7e2c4a9d1f60
Revises: 5b1d9e7c3a42
Create Date: 2026-12-24

New table `admin_second_factors`: per administrator a random nonce, from which
(with JWT_SECRET) the authenticator key is derived, and the last accepted step.

schema_transition EXPAND: the previous release never touches the table.
rollback_to_previous BLOCKED: it would let administrators in with a password alone.
"""

import sqlalchemy as sa

from alembic import op

revision = "7e2c4a9d1f60"
down_revision = "5b1d9e7c3a42"
branch_labels = None
depends_on = None

schema_transition = "EXPAND"
rollback_to_previous = "BLOCKED"


def upgrade() -> None:
    op.create_table(
        "admin_second_factors",
        sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id"), primary_key=True),
        sa.Column("nonce", sa.String(32), nullable=False),
        sa.Column("last_step", sa.BigInteger(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("admin_second_factors")
