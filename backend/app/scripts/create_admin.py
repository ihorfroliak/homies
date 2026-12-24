"""Create an administrator, or give an existing one a new authenticator key.

Admins are never created, and never enrolled, through the public API.

Usage: python -m app.scripts.create_admin admin@homies.example
       python -m app.scripts.create_admin admin@homies.example --new-key

The password is asked for (or read from standard input), never an argument:
arguments stay in the shell history and the process list. The key is shown once.
"""

import argparse
import getpass
import sys

from sqlalchemy import select, update

from app.core.audit import audit
from app.core.db import SessionLocal
from app.core.security import hash_password
from app.modules.identity import second_factor
from app.modules.identity.models import RefreshToken, User
from app.modules.identity.verification import _now


def _password() -> str:
    if sys.stdin.isatty():
        first = getpass.getpass("Password: ")
        if first != getpass.getpass("Repeat: "):
            raise SystemExit("Passwords differ")
        return first
    return sys.stdin.readline().rstrip("\r\n")


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__,
                                     formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("email")
    parser.add_argument("--new-key", action="store_true",
                        help="replace the authenticator key of an existing administrator")
    args = parser.parse_args()
    email = args.email.lower()
    # TD-01: schema is owned by Alembic; this ops tool assumes `alembic upgrade
    # head` has already run. It must not create schema.
    with SessionLocal() as db:
        user = db.scalar(select(User).where(User.email == email))
        if args.new_key:
            if user is None or user.role != "admin":
                raise SystemExit(f"No administrator {email}")
            db.execute(update(RefreshToken).where(RefreshToken.user_id == user.id,
                                                  RefreshToken.revoked_at.is_(None))
                       .values(revoked_at=_now()))
            action = "admin.second_factor_replaced"
        else:
            if user is not None:
                raise SystemExit(f"User {email} already exists")
            password = _password()
            if len(password) < 12:
                raise SystemExit("Admin password must be at least 12 characters")
            user = User(email=email, password_hash=hash_password(password), role="admin")
            db.add(user)
            db.flush()
            action = "admin.created"
        key = second_factor.enrol(db, user)
        audit(db, actor="operator", action=action, entity_type="user", entity_id=user.id)
        db.commit()
    grouped = " ".join(key[i:i + 4] for i in range(0, len(key), 4))
    print(f"Admin {email} ready. Add this key to an authenticator app (time based):\n"
          f"  {grouped}\n  {second_factor.setup_link(email, key)}")


if __name__ == "__main__":
    main()
