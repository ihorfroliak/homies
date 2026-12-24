import os
import re

os.environ["ENV"] = "test"  # must precede app imports: lifespan skips real-DB setup

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import sessionmaker  # noqa: E402
from sqlalchemy.pool import StaticPool  # noqa: E402

from app.core.db import Base, get_db  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.main import app  # noqa: E402
from tests.legacy_runtime import create_legacy_test_app  # noqa: E402

# Tests marked `legacy_runtime` exercise the LEGACY_DORMANT short-stay/booking/
# payment contexts. The Phase-1 app does not route to them (TASK-002 R1), so
# those tests get the test-only legacy composition; every other test runs
# against the real Phase-1 application object.
legacy_app = create_legacy_test_app()


def authorization_date():
    """The calendar date authority validity is judged against: the UTC date
    (current product rule — authority._today and authority.decision_date).

    Not `date.today()`, which is the machine's LOCAL date: in Poland it is a
    day ahead of UTC between local midnight and 01:00/02:00, and a test that
    means "yesterday, so expired" then builds a date that is still valid
    (TASK-005 N-04). Whether validity should follow the Polish civil date is
    an open product/legal question, not a test detail."""
    from datetime import datetime, timezone

    return datetime.now(timezone.utc).date()


def app_for(request):
    return legacy_app if request.node.get_closest_marker("legacy_runtime") else app
from app.modules.identity.models import User  # noqa: E402

engine = create_engine(
    "sqlite://",
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)
TestingSession = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def forbid_sql_on_the_event_loop(target_engine) -> None:
    """PR-003: no SQL may run on a thread that is running an event loop.

    A blocking database call there freezes the whole process — every request
    and the health endpoints with it — for as long as the database does not
    answer (PR-003 Phase A, E7: `upload_media`). Sync handlers run in the
    thread pool and pass; an `async def` handler that touches the session
    directly fails every test that reaches it. LEGACY_DORMANT runtime tests
    are exempt (the dormant Stripe webhook is such a handler; it is not
    composed into the Phase-1 app).
    """
    import asyncio

    from sqlalchemy import event

    @event.listens_for(target_engine, "before_cursor_execute")
    def _not_on_the_loop(conn, cursor, statement, parameters, context, executemany):
        if not _EVENT_LOOP_SQL_GUARD["enabled"]:
            return
        try:
            asyncio.get_running_loop()
        except RuntimeError:
            return
        raise AssertionError("SQL executed on an event-loop thread: " + statement[:80])


_EVENT_LOOP_SQL_GUARD = {"enabled": True}
forbid_sql_on_the_event_loop(engine)


@pytest.fixture(autouse=True)
def _event_loop_sql_guard(request):
    _EVENT_LOOP_SQL_GUARD["enabled"] = request.node.get_closest_marker("legacy_runtime") is None
    yield
    _EVENT_LOOP_SQL_GUARD["enabled"] = True


def _seed_attribute_catalogue():
    """The fast suite builds its schema with create_all, which runs no seeds.

    The rows are read from the migration that owns them rather than copied here:
    two lists of amenity codes drift, and the one that drifts is always the one
    nobody runs.
    """
    import importlib.util
    from pathlib import Path

    from app.modules.properties.models import AttributeDefinition

    # Loaded by path: `alembic` on sys.path is the installed library, and the
    # versions directory is not a package.
    source = (
        Path(__file__).resolve().parents[1]
        / "alembic" / "versions" / "9010d2077493_attribute_catalogue.py"
    )
    spec = importlib.util.spec_from_file_location("_attr_catalogue_seed", source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    with TestingSession() as db:
        if db.query(AttributeDefinition).first() is not None:
            return
        db.add_all(AttributeDefinition(**row) for row in module._seed_rows())
        db.commit()


def _seed_geography():
    """Countries and reference-source namespaces, read from the migration that
    seeds them (TASK-010) — the same rule as the attribute catalogue: one list,
    owned by the migration."""
    import importlib.util
    from pathlib import Path

    from app.modules.geography.models import Country, GeoSource

    source = (
        Path(__file__).resolve().parents[1]
        / "alembic" / "versions" / "e4f6a8b0c2d4_geography_address_classification.py"
    )
    spec = importlib.util.spec_from_file_location("_geo_seed", source)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    with TestingSession() as db:
        if db.get(Country, "PL") is not None:
            return
        db.add_all(Country(**row) for row in module._seed_countries())
        db.flush()
        db.add_all(GeoSource(**row) for row in module._seed_sources())
        db.commit()


@pytest.fixture()
def client(request):
    from app.core.config import settings
    from app.core.ratelimit import limiter

    # Rate limiting is process-global; leave it OFF for ordinary tests so bulk
    # flows do not trip it. The SEC-01 suite turns it on explicitly.
    limiter.reset()
    settings.rate_limit_enabled = False
    Base.metadata.create_all(engine)
    _seed_attribute_catalogue()
    _seed_geography()

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    target = app_for(request)
    target.dependency_overrides[get_db] = override_get_db
    with TestClient(target) as c:
        yield c
    target.dependency_overrides.clear()
    Base.metadata.drop_all(engine)


@pytest.fixture()
def admin_token(client):
    with TestingSession() as db:
        db.add(
            User(
                email="admin@example.com",
                password_hash=hash_password("admin-password-123"),
                role="admin",
            )
        )
        db.commit()
    resp = client.post(
        "/v1/auth/login",
        json={"email": "admin@example.com", "password": "admin-password-123"},
    )
    return resp.json()["access_token"]


# Verification codes never leave the process in tests: the delivery seam is
# swapped for a capture, so a test can read the code the user would have got
# without the code ever appearing in an HTTP response (where production would
# then be one careless change away from leaking it).
SENT_MESSAGES: list[dict] = []


@pytest.fixture(autouse=True)
def _capture_verification_messages(monkeypatch):
    from app.modules.events.providers import DeliveryResult

    SENT_MESSAGES.clear()

    class _Capture:
        def send(self, to, subject, body, idem_key):
            SENT_MESSAGES.append(
                {"to": to, "subject": subject, "body": body, "idem_key": idem_key}
            )
            return DeliveryResult(ok=True)

    monkeypatch.setattr(
        "app.modules.identity.verification.channel_for", lambda name: _Capture()
    )
    monkeypatch.setattr("app.modules.identity.sign_in.channel_for", lambda name: _Capture())
    return SENT_MESSAGES


@pytest.fixture(autouse=True)
def _media_store(tmp_path):
    """Uploaded bytes go to a per-test directory, never to the working tree."""
    from app.modules.media import storage

    storage.use(storage.LocalStorage(str(tmp_path / "media")))
    yield
    storage.use(None)


def last_code() -> str:
    match = re.search(r"\b(\d{6})\b", SENT_MESSAGES[-1]["body"])
    assert match, f"no code in {SENT_MESSAGES[-1]['body']!r}"
    return match.group(1)


def verify_phone(client, token: str, phone: str) -> None:
    """Drive the real endpoints — never set the column directly, or the tests
    stop proving that the flow a user walks actually works."""
    started = client.post(
        "/v1/me/verify/phone/start", json={"phone": phone}, headers=auth(token)
    )
    assert started.status_code == 200, started.text
    confirmed = client.post(
        "/v1/me/verify/phone/confirm", json={"code": last_code()}, headers=auth(token)
    )
    assert confirmed.status_code == 200, confirmed.text


def admin_login(client) -> str:
    """An admin token for whichever database this client is wired to.

    Works for the SQLite and the Postgres client alike by borrowing the
    session the app itself was given, so a test never has to know which engine
    it is running on.
    """
    from app.core.db import get_db
    from sqlalchemy import select

    email = "fixture-admin@example.com"
    source = client.app.dependency_overrides[get_db]()
    db = next(source)
    try:
        if db.scalar(select(User).where(User.email == email)) is None:
            db.add(User(email=email, password_hash=hash_password("admin-password-123"),
                        role="admin"))
            db.commit()
    finally:
        db.close()
    resp = client.post("/v1/auth/login", json={"email": email, "password": "admin-password-123"})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


def verify_ownership(client, owner_token: str, property_id: str) -> None:
    """Take a property claim through the real verification path.

    The owner gives a legal name, an admin verifies every authority on the
    property. Driven through the endpoints rather than by setting the column,
    so every test that publishes also proves the path a real owner walks.
    """
    named = client.put(
        "/v1/me/legal-identity",
        json={"legal_first_name": "Jan", "legal_last_name": "Kowalski"},
        headers=auth(owner_token),
    )
    # 409 means a claim of theirs is already verified and the name is locked —
    # the state this helper exists to reach.
    assert named.status_code in (200, 409), named.text

    admin = admin_login(client)
    authorities = client.get(
        f"/v1/admin/properties/{property_id}/authorities", headers=auth(admin)
    )
    assert authorities.status_code == 200, authorities.text
    for entry in authorities.json():
        if entry["verification_state"] != "VERIFIED":
            done = client.post(
                f"/v1/admin/property-authorities/{entry['id']}/verify", headers=auth(admin)
            )
            assert done.status_code == 200, done.text


def register_and_login(client, email: str, role: str) -> str:
    resp = client.post(
        "/v1/auth/register",
        json={"email": email, "password": "password-123456", "role": role},
    )
    assert resp.status_code == 201, resp.text
    resp = client.post("/v1/auth/login", json={"email": email, "password": "password-123456"})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


# --- Postgres migration-backed schema (TD-01) --------------------------------
# The fast unit suite runs on SQLite (create_all) — it exercises business logic,
# not Postgres-only DB guards. Tests that must validate the REAL schema
# (migrations, exclusion constraint, triggers, concurrency) use the fixtures
# below, which build a fresh schema via Alembic on a real Postgres. They skip
# unless TEST_DATABASE_URL is set (CI-03 provides it; locally point it at the
# dev Postgres).
TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL", "")


@pytest.fixture(scope="session")
def pg_migrated_engine():
    if not TEST_DATABASE_URL:
        pytest.skip("TEST_DATABASE_URL not set — Postgres migration tests skipped")
    from alembic import command
    from sqlalchemy import text

    from app.core.schema import alembic_config

    from app.core.db import create_bounded_engine

    os.environ["ALEMBIC_DATABASE_URL"] = TEST_DATABASE_URL  # env.py reads this first
    # PR-003: the application's own engine shape — bounded pool wait, server
    # statement/lock/idle timeouts and the client deadline — so the Postgres
    # suite runs under the deadlines production runs under, and every test
    # that hooks this engine observes the requests' real traffic.
    eng = create_bounded_engine(TEST_DATABASE_URL)
    forbid_sql_on_the_event_loop(eng)
    with eng.begin() as conn:  # fresh schema every session
        conn.execute(text("DROP SCHEMA public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))
    cfg = alembic_config()
    cfg.set_main_option("sqlalchemy.url", TEST_DATABASE_URL)
    command.upgrade(cfg, "head")
    yield eng
    eng.dispose()


@pytest.fixture()
def pg_client(request, pg_migrated_engine):
    """A TestClient wired to the migration-built Postgres schema, so requests
    hit the real engine (row locks, exclusion constraints). Data is truncated
    between tests; the schema is preserved. Used by the CI-03 concurrency tests
    — SQLite cannot model true multi-connection concurrency."""
    from sqlalchemy import text
    from sqlalchemy.orm import sessionmaker

    from app.core.config import settings
    from app.core.db import get_db

    tables = (
        # Every table a test can write to. A missing name leaks state into the
        # next test: `disputes` was absent since FIN-03 and nothing noticed.
        "moderation_review_requests moderation_decisions reports "
        "unsubscribe_tokens notification_preferences user_notifications alert_deliveries "
        "saved_search_matches saved_search_anchors saved_searches saved_listings "
        "listing_public_generations "
        "notifications domain_events incidents webhook_events disputes "
        "listing_media media_assets file_objects "
        "viewings viewing_blackouts viewing_windows viewing_settings "
        "messages conversation_participants conversations "
        "contact_reveals listing_price_components classified_offers spaces property_authority_scopes "
        "property_authorities "
        "properties representation_mandate_scopes representation_mandates "
        "organization_memberships organization_legal_parties organizations "
        "person_legal_parties legal_parties verification_codes sign_in_codes admin_second_factors "
        "journal_lines journal_entries ledger_accounts payments bookings "
        "host_blocks listings host_profiles refresh_tokens audit_log users "
        "geo_external_refs addresses geo_areas localities admin_areas"
    ).split()
    with pg_migrated_engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {', '.join(tables)} RESTART IDENTITY CASCADE"))

    Session = sessionmaker(bind=pg_migrated_engine, autoflush=False, expire_on_commit=False)

    def override_get_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    settings.rate_limit_enabled = False
    target = app_for(request)
    target.dependency_overrides[get_db] = override_get_db
    with TestClient(target) as c:
        yield c
    target.dependency_overrides.clear()


@pytest.fixture()
def pg_session(pg_migrated_engine):
    """A session on the migration-built Postgres schema, cleaned between tests
    (data only — schema is preserved)."""
    from sqlalchemy import text
    from sqlalchemy.orm import sessionmaker

    tables = (
        # Every table a test can write to. A missing name leaks state into the
        # next test: `disputes` was absent since FIN-03 and nothing noticed.
        "moderation_review_requests moderation_decisions reports "
        "unsubscribe_tokens notification_preferences user_notifications alert_deliveries "
        "saved_search_matches saved_search_anchors saved_searches saved_listings "
        "listing_public_generations "
        "notifications domain_events incidents webhook_events disputes "
        "listing_media media_assets file_objects "
        "viewings viewing_blackouts viewing_windows viewing_settings "
        "messages conversation_participants conversations "
        "contact_reveals listing_price_components classified_offers spaces property_authority_scopes "
        "property_authorities "
        "properties representation_mandate_scopes representation_mandates "
        "organization_memberships organization_legal_parties organizations "
        "person_legal_parties legal_parties verification_codes sign_in_codes admin_second_factors "
        "journal_lines journal_entries ledger_accounts payments bookings "
        "host_blocks listings host_profiles refresh_tokens audit_log users "
        "geo_external_refs addresses geo_areas localities admin_areas"
    ).split()
    with pg_migrated_engine.begin() as conn:
        conn.execute(text(f"TRUNCATE {', '.join(tables)} RESTART IDENTITY CASCADE"))
    Session = sessionmaker(bind=pg_migrated_engine, expire_on_commit=False)
    db = Session()
    try:
        yield db
    finally:
        db.close()


@pytest.fixture()
def stripe_webhook(monkeypatch):
    """Real StripeConnectProvider wired to a locally generated signing secret.

    Lives here (not in a test module) so every suite that drives the production
    webhook can request it without importing it — importing a fixture makes its
    name collide with the test parameter (ruff F811).
    """
    import secrets

    import app.modules.payments.router as payments_router
    from app.core.config import settings
    from app.modules.payments.provider import StripeConnectProvider

    secret = "whsec_" + secrets.token_hex(24)
    monkeypatch.setattr(settings, "stripe_webhook_secret", secret)
    provider = StripeConnectProvider(api_key="sk_test_" + secrets.token_hex(12))
    monkeypatch.setattr(payments_router, "provider", provider)
    return secret


def auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


def fire_webhook(client, intent_id: str, secret: str = "dev-webhook-secret"):
    return client.post(
        "/v1/payments/webhook/simulated",
        json={"intent_id": intent_id, "event": "payment_intent.succeeded"},
        headers={"X-Webhook-Secret": secret},
    )


def drain_notifications(max_rounds: int = 20):
    """Run the notification worker against the test DB until no notification is
    due for delivery (all delivered/dead, or scheduled for the future).
    Deterministic — the background worker is disabled in tests."""
    from datetime import datetime, timezone

    from sqlalchemy import func, select

    from app.modules.events import worker
    from app.modules.events.models import Notification

    for _ in range(max_rounds):
        with TestingSession() as db:
            worker.run_once(db, batch=100)
        with TestingSession() as db:
            due = db.scalar(
                select(func.count()).select_from(Notification).where(
                    Notification.status.in_(("pending", "failed")),
                    Notification.next_attempt_at <= datetime.now(timezone.utc),
                )
            )
        if not due:
            break


def assert_unhandled_500(response, caplog, exc_type: type[BaseException],
                         request_id: str | None = None) -> None:
    """The request failed with an exception nothing handled.

    Since PR-001R F1 the request-id middleware turns such an exception into a
    generic 500 (with X-Request-ID) and logs it, instead of letting it escape
    to the server — so the test client sees the 500 a real client sees, and
    the exception is asserted from the log record. The correlation is asserted
    too (CONV-001A CV-N3): the response carries X-Request-ID, it is the
    caller's id when one was supplied, and the logged record carries the same id.
    """
    assert response.status_code == 500, response.text
    assert response.json() == {"detail": "Internal Server Error"}
    rid = response.headers.get("X-Request-ID")
    assert rid, "the 500 carries no X-Request-ID"
    if request_id is not None:
        assert rid == request_id, (rid, request_id)
    logged = [r for r in caplog.records if r.name == "homies.http" and r.exc_info]
    assert logged and issubclass(logged[-1].exc_info[0], exc_type), logged
    assert getattr(logged[-1], "request_id", None) == rid, (logged[-1].__dict__.get("request_id"), rid)
