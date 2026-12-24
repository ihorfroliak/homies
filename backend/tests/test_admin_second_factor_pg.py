"""LAUNCH-001 on PostgreSQL: one code cannot open two sessions in a race."""

import base64
import time
from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_password
from app.modules.identity import second_factor
from app.modules.identity.models import User


def test_one_code_one_entry_under_a_race(pg_migrated_engine, pg_session):
    with Session(pg_migrated_engine) as db:
        user = User(email="wyscig-admin@example.com", password_hash=hash_password("x" * 12), role="admin")
        db.add(user)
        db.flush()
        key = base64.b32decode(second_factor.enrol(db, user))
        db.commit()
    now = time.time()
    code = second_factor.code_at(key, int(now) // second_factor.STEP_SECONDS)

    def attempt(_):
        with Session(pg_migrated_engine) as db:
            who = db.scalar(select(User).where(User.email == "wyscig-admin@example.com"))
            ok = second_factor.redeem(db, who, code, now)
            db.commit()
            return ok

    with ThreadPoolExecutor(6) as pool:
        assert sum(pool.map(attempt, range(6))) == 1
