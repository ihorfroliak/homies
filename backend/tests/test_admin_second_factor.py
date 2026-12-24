"""LAUNCH-001: administrators need a second factor, through every door."""

import base64
import io
import sys
import time

import pytest
from sqlalchemy import select

from app.core.audit import AuditLog
from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.modules.identity import second_factor
from app.modules.identity.models import AdminSecondFactor, User
from tests.conftest import TestingSession, admin_login, auth, register_and_login

EMAIL, PASSWORD = "szef@example.com", "bardzo-dlugie-haslo"


def _code(key: str, offset: int = 0) -> str:
    return second_factor.code_at(base64.b32decode(key),
                                 int(time.time()) // second_factor.STEP_SECONDS + offset)


@pytest.fixture
def key(client):
    """An administrator with an authenticator; the key as the app holds it."""
    with TestingSession() as db:
        user = User(email=EMAIL, password_hash=hash_password(PASSWORD), role="admin")
        db.add(user)
        db.flush()
        key = second_factor.enrol(db, user)
        db.commit()
    return key


def sign_in(client, code=None, email=EMAIL, password=PASSWORD):
    return client.post("/v1/auth/login/admin",
                       json={"email": email, "password": password, "code": code})


def test_codes_match_rfc_6238():
    key = b"12345678901234567890"
    for at, expected in ((59, "287082"), (1111111109, "081804"), (2000000000, "279037")):
        assert second_factor.code_at(key, at // 30) == expected


def test_password_and_code_open_the_team_app(client, key):
    done = sign_in(client, _code(key))
    assert done.status_code == 200 and set(done.json()) == {"access_token", "expires_in"}
    assert client.get("/v1/admin/work", headers=auth(done.json()["access_token"])).status_code == 200


def test_a_code_works_once_and_an_older_one_never_after_it(client, key):
    code = _code(key)
    assert sign_in(client, code).status_code == 200
    assert sign_in(client, code).status_code == 401
    assert sign_in(client, _code(key, -1)).status_code == 401


def test_every_refusal_sounds_the_same(client, key):
    register_and_login(client, "gosc@example.com", "guest")
    right = _code(key)
    wrong = f"{(int(right) + 1) % 1_000_000:06d}"
    answers = [sign_in(client), sign_in(client, wrong), sign_in(client, "abcdef"), sign_in(client, ""),
               sign_in(client, _code(key, 10)), sign_in(client, right, password="nie-to-haslo"),
               sign_in(client, right, email="nikt@example.com"),
               sign_in(client, right, email="gosc@example.com", password="password123")]
    assert {(a.status_code, a.text) for a in answers} == {(401, answers[0].text)}


def test_the_public_door_and_old_tokens_do_not_lead_in(client, key):
    assert client.post("/v1/auth/login", json={"email": EMAIL, "password": PASSWORD}).status_code == 401
    with TestingSession() as db:
        user = db.scalar(select(User).where(User.email == EMAIL))
        stale = create_access_token(user.id, "admin")
        refused = [r.data["reason"] for r in db.scalars(
            select(AuditLog).where(AuditLog.action == "admin.sign_in_refused"))]
    for path in ("/v1/admin/work", "/v1/admin/moderation/queue", "/v1/me"):
        assert client.get(path, headers=auth(stale)).status_code == 401, path
    assert refused == ["PUBLIC_SIGN_IN"]


def test_enrolling_ends_sessions_opened_with_a_password_alone(client):
    token = admin_login(client)
    pair = client.post("/v1/auth/login", json={"email": "fixture-admin@example.com",
                                               "password": "admin-password-123"}).json()
    with TestingSession() as db:
        second_factor.enrol(db, db.scalar(select(User).where(User.role == "admin")))
        db.commit()
    assert client.get("/v1/admin/work", headers=auth(token)).status_code == 401
    refresh = client.post("/v1/auth/refresh", json={"refresh_token": pair["refresh_token"]})
    assert refresh.status_code == 401


def test_outside_development_an_administrator_without_one_cannot_enter(client, monkeypatch):
    token = admin_login(client)
    assert client.get("/v1/admin/work", headers=auth(token)).status_code == 200
    monkeypatch.setattr(settings, "env", "production")
    assert client.get("/v1/admin/work", headers=auth(token)).status_code == 401
    assert sign_in(client, "123456", "fixture-admin@example.com", "admin-password-123").status_code == 401


def test_ordinary_people_are_not_affected(client, monkeypatch):
    monkeypatch.setattr(settings, "env", "production")
    token = register_and_login(client, "gosc2@example.com", "guest")
    assert client.get("/v1/me", headers=auth(token)).status_code == 200


def test_the_database_holds_no_key_and_a_new_secret_ends_it(client, key, monkeypatch):
    with TestingSession() as db:
        stored = db.scalars(select(AdminSecondFactor)).one()
        assert base64.b32decode(key).hex() not in stored.nonce and key not in stored.nonce
    code = _code(key)
    monkeypatch.setattr(settings, "jwt_secret", "another-secret-another-secret-another-secret")
    assert sign_in(client, code).status_code == 401


def test_the_operator_script_creates_and_replaces(client, monkeypatch, capsys):
    from app.scripts import create_admin

    monkeypatch.setattr(create_admin, "SessionLocal", TestingSession)

    def run(*args, typed=""):
        monkeypatch.setattr(sys, "argv", ["create_admin", *args])
        monkeypatch.setattr(sys, "stdin", io.StringIO(typed))
        create_admin.main()
        return capsys.readouterr().out.split("secret=")[1].split("&")[0]

    with pytest.raises(SystemExit):
        run("Nowy@example.com", typed="krotkie\n")
    first = run("Nowy@example.com", typed="bardzo-dlugie-haslo\n")
    assert sign_in(client, _code(first), "nowy@example.com").status_code == 200
    with pytest.raises(SystemExit):
        run("nowy@example.com", typed="bardzo-dlugie-haslo\n")
    second = run("nowy@example.com", "--new-key")
    assert sign_in(client, _code(first, 1), "nowy@example.com").status_code == 401
    assert sign_in(client, _code(second), "nowy@example.com").status_code == 200
    register_and_login(client, "gosc3@example.com", "guest")
    with pytest.raises(SystemExit):
        run("gosc3@example.com", "--new-key")
