"""AUTH-001: signing in or up with a one-time code sent to an e-mail or a phone."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select

from app.core.config import settings
from app.modules.events.providers import StubSmsChannel
from app.modules.identity.models import SignInCode, User
from app.modules.identity.verification import MAX_ATTEMPTS
from tests.conftest import (
    SENT_MESSAGES,
    TestingSession,
    auth,
    last_code,
    register_and_login,
    verify_phone,
)

EMAIL = {"email": "nowa@example.com"}
PHONE = {"phone": "+48501234567"}


def start(client, target):
    return client.post("/v1/auth/code/start", json=target)


def confirm(client, target, code, **extra):
    return client.post("/v1/auth/code/confirm", json={**target, "code": code, **extra})


def enter(client, target, **extra):
    assert start(client, target).status_code == 200
    response = confirm(client, target, last_code(), **extra)
    assert response.status_code == 200, response.text
    return response.json()


def me(client, tokens):
    return client.get("/v1/me", headers=auth(tokens["access_token"]))


def wrong(code: str) -> str:
    return f"{(int(code) + 1) % 1_000_000:06d}"


@pytest.mark.parametrize("target, proven, other", [
    (EMAIL, "email_verified_at", "phone"), (PHONE, "phone_verified_at", "email"),
])
def test_a_new_person_is_in_with_one_code_and_comes_back_to_the_same_account(
        client, target, proven, other):
    first = enter(client, target, full_name="Anna Nowak")
    assert first["created"] is True
    account = me(client, first).json()
    assert account[proven] is not None and account[other] is None
    assert (account["full_name"], account["role"]) == ("Anna Nowak", "guest")

    second = enter(client, target, full_name="Ktoś Inny")
    assert second["created"] is False
    again = me(client, second).json()
    assert (again["id"], again["full_name"]) == (account["id"], "Anna Nowak")


def test_the_code_is_sent_not_returned_and_not_put_in_the_message_key(client):
    response = start(client, EMAIL)
    code = last_code()
    assert code not in response.text
    assert code not in SENT_MESSAGES[-1]["idem_key"]
    assert SENT_MESSAGES[-1]["to"] == EMAIL["email"]


def test_start_answers_the_same_with_and_without_an_account(client):
    register_and_login(client, "znana@example.com", "guest")
    known = start(client, {"email": "znana@example.com"})
    unknown = start(client, {"email": "zagadka@example.com"})
    assert known.status_code == unknown.status_code == 200
    assert known.json() == {**unknown.json(), "destination_masked": "z***@example.com"}


def test_email_case_does_not_split_an_account(client):
    first = me(client, enter(client, {"email": "Anna@Example.com"})).json()
    second = me(client, enter(client, {"email": "anna@example.com"})).json()
    assert first["id"] == second["id"]


def test_a_code_works_once_and_only_for_its_own_destination(client):
    start(client, EMAIL)
    code = last_code()
    assert confirm(client, {"email": "obca@example.com"}, code).status_code == 400
    assert confirm(client, EMAIL, code).status_code == 200
    assert confirm(client, EMAIL, code).status_code == 400


def test_a_new_code_kills_the_old_one(client):
    start(client, EMAIL)
    old = last_code()
    start(client, EMAIL)
    if last_code() != old:
        assert confirm(client, EMAIL, old).status_code == 400
    assert confirm(client, EMAIL, last_code()).status_code == 200


def test_guesses_run_out_and_then_even_the_right_code_is_refused(client):
    start(client, EMAIL)
    code = last_code()
    answers = {confirm(client, EMAIL, wrong(code)).text for _ in range(MAX_ATTEMPTS)}
    answers.add(confirm(client, EMAIL, code).text)
    assert len(answers) == 1 and "Invalid or expired code" in answers.pop()
    with TestingSession() as db:
        assert db.scalar(select(User).where(User.email == EMAIL["email"])) is None


def test_an_expired_code_is_refused(client):
    start(client, EMAIL)
    with TestingSession() as db:
        db.scalars(select(SignInCode)).one().expires_at = (
            datetime.now(timezone.utc) - timedelta(seconds=1))
        db.commit()
    assert confirm(client, EMAIL, last_code()).status_code == 400


def test_the_first_proof_of_an_email_locks_out_whoever_registered_it_unproven(client):
    """Pre-hijacking: a stranger registers the victim's address and waits."""
    stranger = {"email": "ofiara@example.com", "password": "stranger-password"}
    client.post("/v1/auth/register", json=stranger)
    session = client.post("/v1/auth/login", json=stranger).json()
    verify_phone(client, session["access_token"], "+48600700800")

    owner = me(client, enter(client, {"email": stranger["email"]})).json()

    assert owner["phone"] is None and owner["email_verified_at"] is not None
    assert client.post("/v1/auth/login", json=stranger).status_code == 401
    assert client.post("/v1/auth/refresh",
                       json={"refresh_token": session["refresh_token"]}).status_code == 401
    # The stranger's phone now opens a different account, not the victim's.
    assert me(client, enter(client, {"phone": "+48600700800"})).json()["id"] != owner["id"]


def test_a_proven_account_keeps_its_password(client):
    enter(client, {"email": "stala@example.com"})
    with TestingSession() as db:
        user = db.scalars(select(User).where(User.email == "stala@example.com")).one()
        from app.core.security import hash_password
        user.password_hash = hash_password("my-own-password")
        db.commit()
    enter(client, {"email": "stala@example.com"})
    assert client.post("/v1/auth/login", json={
        "email": "stala@example.com", "password": "my-own-password"}).status_code == 200


def test_a_verified_phone_opens_the_account_it_belongs_to(client):
    token = register_and_login(client, "telefon@example.com", "guest")
    verify_phone(client, token, PHONE["phone"])
    assert me(client, enter(client, PHONE)).json()["email"] == "telefon@example.com"


def test_an_administrator_gets_no_code_and_no_hint(client):
    with TestingSession() as db:
        db.add(User(email="szef@example.com", password_hash="x", role="admin"))
        db.commit()
    before = len(SENT_MESSAGES)
    assert start(client, {"email": "szef@example.com"}).status_code == 200
    assert len(SENT_MESSAGES) == before
    assert confirm(client, {"email": "szef@example.com"}, "000000").status_code == 400


@pytest.mark.parametrize("body", [
    {}, {**EMAIL, **PHONE}, {"phone": "501234567"}, {"email": "nie-adres"},
    {"phone": "+1900555123"},  # a country that gets no SMS
])
def test_unusable_destinations_are_refused_without_a_message(client, body):
    assert start(client, body).status_code == 422
    assert SENT_MESSAGES == []


def test_outside_development_a_stub_channel_says_it_is_off(client, monkeypatch):
    monkeypatch.setattr("app.modules.identity.sign_in.channel_for", lambda name: StubSmsChannel())
    monkeypatch.setattr(settings, "env", "production")
    assert start(client, PHONE).status_code == 503


def test_a_failed_delivery_leaves_no_live_code(client, monkeypatch):
    class Broken:
        def send(self, **kw):
            return None

    monkeypatch.setattr("app.modules.identity.sign_in.channel_for", lambda name: Broken())
    assert start(client, EMAIL).status_code == 502
    with TestingSession() as db:
        assert db.scalars(select(SignInCode)).all() == []


def test_one_destination_cannot_be_flooded(client, monkeypatch):
    monkeypatch.setattr(settings, "rate_limit_enabled", True)
    codes = [start(client, EMAIL).status_code for _ in range(4)]
    assert codes == [200, 200, 200, 429]


def test_a_phone_only_account_is_not_asked_to_verify_an_email_it_lacks(client):
    tokens = enter(client, PHONE)
    response = client.post("/v1/me/verify/email/start", headers=auth(tokens["access_token"]))
    assert response.status_code == 409
