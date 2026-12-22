"""AUTH-001: sign-in codes, and accounts that have only a phone.

Revision ID: 5b1d9e7c3a42
Revises: 23e89acb98b4
Create Date: 2026-12-22

New table `sign_in_codes`: one-time codes keyed by destination, because the
person has no account yet. `users.email` loses NOT NULL: an account opened with
a phone has no address, and inventing one would later receive somebody's mail.
A CHECK keeps every account reachable by at least one of the two.

schema_transition EXPAND: the previous release always writes an e-mail and never
reads the table. rollback_to_previous BLOCKED: it cannot serialize an account
without an e-mail, and those people could no longer sign in at all.

Downgrade (dev only) refuses while phone-only accounts exist.
"""

import sqlalchemy as sa

from alembic import op

revision = "5b1d9e7c3a42"
down_revision = "23e89acb98b4"
branch_labels = None
depends_on = None

schema_transition = "EXPAND"
rollback_to_previous = "BLOCKED"


def upgrade() -> None:
    op.create_table(
        "sign_in_codes",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("channel", sa.String(8), nullable=False),
        sa.Column("destination", sa.String(255), nullable=False),
        sa.Column("code_hash", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("channel IN ('email', 'phone')", name="ck_sign_in_codes_channel"),
    )
    op.create_index("ix_sign_in_codes_destination", "sign_in_codes", ["channel", "destination"])
    op.alter_column("users", "email", existing_type=sa.String(255), nullable=True)
    op.create_check_constraint("ck_users_reachable", "users",
                               "email IS NOT NULL OR phone IS NOT NULL")


def downgrade() -> None:
    op.drop_constraint("ck_users_reachable", "users", type_="check")
    op.alter_column("users", "email", existing_type=sa.String(255), nullable=False)
    op.drop_index("ix_sign_in_codes_destination", table_name="sign_in_codes")
    op.drop_table("sign_in_codes")
