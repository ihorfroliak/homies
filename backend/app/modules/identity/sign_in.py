"""Signing in, or signing up, with a one-time code sent to an e-mail or a phone (AUTH-001).

Shares the code rules with `verification` (length, lifetime, attempt cap, HMAC)
but is keyed by the destination: the caller has no account yet, or has not said
which one. What each rule is for:

* the answer to `start` never depends on whether an account exists;
* one live code per destination, and its row is locked while a guess is judged,
  so parallel guesses cannot share one attempt;
* a code proves control of the address NOW. If an account was registered earlier
  with this e-mail and nobody ever proved it, whoever did that may be a stranger
  waiting for the real owner: their password, sessions and phone stop working;
* administrators never sign in this way.
"""

from __future__ import annotations

import hmac
import re
import secrets
from datetime import datetime, timedelta
from typing import Literal

from sqlalchemy import select, update
from sqlalchemy.orm import Session

from app.core import business_metrics as metrics
from app.core.audit import audit
from app.core.config import DEV_ENVIRONMENTS, settings
from app.core.security import hash_password
from app.modules.events.providers import StubEmailChannel, StubSmsChannel, channel_for
from app.modules.identity.models import RefreshToken, SignInCode, User
from app.modules.identity.verification import (
    CHANNELS,
    CODE_TTL_SECONDS,
    MAX_ATTEMPTS,
    _aware,
    _now,
    hash_code,
    new_code,
)

SignInChannel = Literal["email", "phone"]


def available(channel: SignInChannel) -> bool:
    """A stub only logs. Outside development, promising a code that nobody will
    receive is worse than saying the channel is off."""
    provider = channel_for(CHANNELS[channel])
    stub = isinstance(provider, (StubEmailChannel, StubSmsChannel))
    return not stub or settings.env.lower() in DEV_ENVIRONMENTS


def phone_allowed(phone: str) -> bool:
    """SMS to arbitrary countries is how code endpoints get drained of money."""
    prefixes = [p.strip() for p in settings.sign_in_phone_prefixes.split(",") if p.strip()]
    return any(re.fullmatch(re.escape(p) + r"\d{6,12}", phone) for p in prefixes)


def account_for(db: Session, channel: SignInChannel, destination: str) -> User | None:
    column = User.email if channel == "email" else User.phone
    return db.scalar(select(User).where(column == destination))


def issue(db: Session, channel: SignInChannel, destination: str) -> bool:
    """Replace any live code with a new one and send it. False: not delivered."""
    db.execute(
        update(SignInCode)
        .where(SignInCode.channel == channel, SignInCode.destination == destination,
               SignInCode.consumed_at.is_(None))
        .values(consumed_at=_now())
    )
    code = new_code()
    row = SignInCode(channel=channel, destination=destination, code_hash=hash_code(code),
                     expires_at=_now() + timedelta(seconds=CODE_TTL_SECONDS))
    db.add(row)
    db.flush()
    user = account_for(db, channel, destination)
    if user is not None and user.role == "admin":
        return True  # a code nobody receives: the same answer, no way in
    minutes = CODE_TTL_SECONDS // 60
    result = channel_for(CHANNELS[channel]).send(
        to=destination,
        subject="Homies – kod logowania",
        body=(f"Kod logowania Homies: {code}. Wazny {minutes} min. Nie podawaj go nikomu. / "
              f"Homies sign-in code: {code}. Valid for {minutes} min. Never share it."),
        idem_key=f"sign-in:{row.id}",
    )
    return bool(getattr(result, "ok", False))


def redeem(db: Session, channel: SignInChannel, destination: str, code: str) -> bool:
    """Judge one guess. The caller commits either way: a spent attempt must survive."""
    row = db.scalar(
        select(SignInCode)
        .where(SignInCode.channel == channel, SignInCode.destination == destination,
               SignInCode.consumed_at.is_(None))
        .order_by(SignInCode.created_at.desc())
        .limit(1)
        .with_for_update()
    )
    if row is None or _aware(row.expires_at) < _now() or row.attempts >= MAX_ATTEMPTS:
        return False
    row.attempts += 1
    if not hmac.compare_digest(row.code_hash, hash_code(code)):
        return False
    row.consumed_at = _now()
    return True


def _take_back(db: Session, user: User, now: datetime) -> None:
    """The first proof of an e-mail that was registered but never proven."""
    user.password_hash = hash_password(secrets.token_urlsafe(48))
    user.phone = None
    user.phone_verified_at = None
    user.email_verified_at = now
    db.execute(update(RefreshToken)
               .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
               .values(revoked_at=now))
    audit(db, actor=user.id, action="user.claimed_by_email_code", entity_type="user",
          entity_id=user.id)


def sign_in(db: Session, channel: SignInChannel, destination: str,
            full_name: str) -> tuple[User | None, bool]:
    """The account behind a redeemed code, created if there is none. (user, created).

    None means the account may not be entered this way (an administrator).
    """
    now = _now()
    user = account_for(db, channel, destination)
    if user is not None:
        if user.role == "admin":
            return None, False
        if channel == "email" and user.email_verified_at is None:
            _take_back(db, user, now)
        return user, False
    user = User(
        email=destination if channel == "email" else None,
        phone=destination if channel == "phone" else None,
        email_verified_at=now if channel == "email" else None,
        phone_verified_at=now if channel == "phone" else None,
        # No password was chosen; nobody knows this one, so only a code opens the account.
        password_hash=hash_password(secrets.token_urlsafe(48)),
        full_name=full_name.strip(),
        role="guest",
    )
    db.add(user)
    db.flush()
    audit(db, actor=user.id, action="user.registered", entity_type="user", entity_id=user.id)
    metrics.record_registration(db, user.role)
    return user, True
