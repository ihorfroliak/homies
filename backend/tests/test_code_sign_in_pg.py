"""AUTH-001 on PostgreSQL: parallel guesses cannot share an attempt or a code."""

from concurrent.futures import ThreadPoolExecutor

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.modules.identity import sign_in
from app.modules.identity.models import SignInCode
from app.modules.identity.verification import MAX_ATTEMPTS
from tests.conftest import last_code

WHERE = ("email", "wyscig@example.com")


def _issue(engine) -> str:
    with Session(engine) as db:
        assert sign_in.issue(db, *WHERE)
        db.commit()
    return last_code()


def _redeem(engine, code: str) -> bool:
    with Session(engine) as db:
        ok = sign_in.redeem(db, *WHERE, code)
        db.commit()
        return ok


def test_parallel_wrong_guesses_each_cost_an_attempt(pg_migrated_engine, pg_session):
    code = _issue(pg_migrated_engine)
    bad = f"{(int(code) + 1) % 1_000_000:06d}"
    with ThreadPoolExecutor(8) as pool:
        assert not any(pool.map(lambda _: _redeem(pg_migrated_engine, bad), range(12)))
    with Session(pg_migrated_engine) as db:
        assert db.scalars(select(SignInCode)).one().attempts == MAX_ATTEMPTS
    assert _redeem(pg_migrated_engine, code) is False


def test_the_right_code_opens_the_door_once_under_a_race(pg_migrated_engine, pg_session):
    code = _issue(pg_migrated_engine)
    with ThreadPoolExecutor(4) as pool:
        assert sum(pool.map(lambda _: _redeem(pg_migrated_engine, code), range(4))) == 1


def test_an_account_needs_an_email_or_a_phone(pg_migrated_engine, pg_session):
    with pytest.raises(IntegrityError, match="ck_users_reachable"), pg_migrated_engine.begin() as c:
        c.execute(text("INSERT INTO users (id, password_hash, full_name, role, created_at) "
                       "VALUES ('x', 'x', '', 'guest', now())"))
