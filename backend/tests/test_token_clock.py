"""LAUNCH-001: a small clock difference must not sign people out."""

from datetime import datetime, timedelta, timezone

import jwt
import pytest

from app.core.config import settings
from tests.conftest import auth, register_and_login


@pytest.mark.parametrize("issued, expires, status", [
    (0, 1800, 200),
    (3, 1800, 200),      # issued by a server whose clock is a little ahead
    (60, 1800, 401),     # far in the future: not a clock difference
    (-1800, -60, 401),   # expired stays expired
])
def test_tokens_near_the_edge_of_the_clock(client, issued, expires, status):
    me = client.get("/v1/me", headers=auth(register_and_login(client, "zegar@example.com", "guest")))
    now = datetime.now(timezone.utc)
    token = jwt.encode({"sub": me.json()["id"], "role": "guest", "type": "access",
                        "iat": now + timedelta(seconds=issued), "exp": now + timedelta(seconds=expires)},
                       settings.jwt_secret, algorithm="HS256")
    assert client.get("/v1/me", headers=auth(token)).status_code == status
