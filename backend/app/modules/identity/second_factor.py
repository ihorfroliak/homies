"""The administrators' second factor: a code from an authenticator app (LAUNCH-001).

RFC 6238 (SHA-1, 6 digits, 30 s), standard library only. Rules:

* outside development every administrator needs it; in development it applies
  once an account is enrolled;
* enrolling happens on the server (app/scripts/create_admin.py), never over the
  web: otherwise whoever first learned the password could enrol their own phone;
* the key is derived from JWT_SECRET and a stored random nonce. The database
  alone yields no key; changing JWT_SECRET means enrolling again;
* a code works once: the last accepted time step is stored under a row lock.
"""

import base64
import hashlib
import hmac
import secrets
import time
from urllib.parse import quote

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import DEV_ENVIRONMENTS, settings
from app.modules.identity.models import AdminSecondFactor, User

STEP_SECONDS = 30
WINDOW = 1  # one step either side: phone clocks drift


def _key(factor: AdminSecondFactor) -> bytes:
    label = f"admin-second-factor:{factor.user_id}:{factor.nonce}".encode()
    return hmac.new(settings.jwt_secret.encode(), label, hashlib.sha256).digest()[:20]


def code_at(key: bytes, step: int) -> str:
    digest = hmac.new(key, step.to_bytes(8, "big"), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    number = int.from_bytes(digest[offset:offset + 4], "big") & 0x7FFFFFFF
    return f"{number % 1_000_000:06d}"


def applies(db: Session, user: User) -> bool:
    """Whether this administrator may act only with a second factor."""
    return (settings.env.lower() not in DEV_ENVIRONMENTS
            or db.get(AdminSecondFactor, user.id) is not None)


def enrol(db: Session, user: User) -> str:
    """Give the account a new key, ending any earlier one. Returns it in base32."""
    factor = db.get(AdminSecondFactor, user.id)
    if factor is None:
        factor = AdminSecondFactor(user_id=user.id, nonce="", last_step=0)
        db.add(factor)
    factor.nonce = secrets.token_hex(16)
    factor.last_step = 0
    db.flush()
    return base64.b32encode(_key(factor)).decode()


def setup_link(email: str, key: str) -> str:
    return f"otpauth://totp/{quote(f'Homies:{email}')}?secret={key}&issuer=Homies"


def redeem(db: Session, user: User, code: str | None, now: float | None = None) -> bool:
    """Judge one code. The caller commits."""
    factor = db.scalar(select(AdminSecondFactor).where(AdminSecondFactor.user_id == user.id)
                       .with_for_update().execution_options(populate_existing=True))
    digits = "".join((code or "").split())
    if factor is None or len(digits) != 6 or not digits.isascii() or not digits.isdigit():
        return False
    key, current = _key(factor), int(time.time() if now is None else now) // STEP_SECONDS
    for step in range(current - WINDOW, current + WINDOW + 1):
        if step > factor.last_step and hmac.compare_digest(code_at(key, step), digits):
            factor.last_step = step
            return True
    return False
