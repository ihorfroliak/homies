"""Application composition — which bounded contexts a running process exposes.

The Phase-1 product is the LONG_TERM marketplace (docs/canonical/02). The
short-stay, booking and payment runtime is LEGACY_DORMANT: its code, tables and
migrations stay in the repository, but a Phase-1 process neither routes to it
nor starts its workers. This file is the single place that decides that — an
import convention alone did not (TASK-001 F-01).

`create_phase1_app()` is the only composition a deployable process uses
(`app.main:app`). The legacy routers are listed nowhere in this package; the
test harness in tests/legacy_runtime.py composes them explicitly so their
historical tests keep running without making them part of the product.
"""

import math
from collections.abc import Callable, Sequence
from contextlib import asynccontextmanager
from dataclasses import dataclass

import anyio.to_thread
from fastapi import APIRouter, FastAPI, Request, Response
from fastapi.encoders import jsonable_encoder
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from prometheus_client import CONTENT_TYPE_LATEST, Gauge, generate_latest
from sqlalchemy import exc as sa_exc

from app.core.config import settings, validate_security_config
from app.core.db_failures import database_unavailable_handler
from app.core.health import check_database_async
from app.core.http_metrics import http_metrics_middleware
from app.core.ratelimit import client_ip, limiter, resolve_policy
from app.core.request_id import request_id_middleware
from app.core.schema import ensure_schema, verify_ledger_privileges, verify_schema_privileges

API_V1 = "/v1"

# PR-003: sync endpoints run on AnyIO's worker threads; when they are all taken
# (requests stuck on the database) new requests queue. Set at scrape time.
THREADPOOL_IN_USE = Gauge("homies_threadpool_tokens_in_use",
                          "Worker-thread tokens held by sync request handlers")
THREADPOOL_TOTAL = Gauge("homies_threadpool_tokens_total", "Worker-thread tokens available")


@dataclass(frozen=True)
class BackgroundWorker:
    """A worker the process runs for its whole lifetime.

    `enabled` is read at startup, not at composition time, so configuration
    loaded after import still decides.
    """

    name: str
    start: Callable[[], None]
    stop: Callable[[], None]
    enabled: Callable[[], bool]


# Declared so the generated OpenAPI has global tag definitions (Spectral
# operation-tag-defined). Only tags of the composed routers are emitted.
TAG_DESCRIPTIONS = {
    "identity": "Registration, authentication, tokens, profiles, verification.",
    "organizations": "Agencies and companies, memberships and representation mandates.",
    "properties": "Physical objects and the free long-term listings board.",
    "conversations": "Messages between a seeker and whoever manages a listing.",
    "viewings": "Viewing windows, slots and appointments.",
    "media": "Property photos and floor plans, moderated before they are public.",
    "geography": "Countries, administrative areas and localities: public reference data.",
    "saved": "A user's saved listings and saved searches (TASK-014).",
    "notifications": "A user's inbox, notification preferences and unsubscribe (TASK-014).",
    "reports": "Reporting a listing to Homies moderation, one's own reports, and asking "
               "for a hold on one's listing to be reviewed (TASK-015).",
    "moderation": "Moderators: the report queue, target review and decisions (TASK-015).",
    "admin": "Operations surface: users, audit, notifications, property authority.",
    "ops": "Health and metrics.",
    # Legacy tags — only present when a legacy test composition includes them.
    "listings": "LEGACY short-stay listings and host calendar blocks.",
    "bookings": "LEGACY booking lifecycle.",
    "payments": "LEGACY Stripe webhooks and host payouts.",
}


def phase1_routers() -> list[APIRouter]:
    """The Phase-1 HTTP surface. Imported lazily so composing an app is the
    act that pulls a context into the process, not importing this module."""
    from app.modules.admin.queues import router as admin_queues_router
    from app.modules.admin.router import router as admin_router
    from app.modules.engagement.router import router as conversations_router
    from app.modules.engagement.viewings import router as viewings_router
    from app.modules.geography.router import router as geography_router
    from app.modules.identity.organizations import router as organizations_router
    from app.modules.identity.router import router as identity_router
    from app.modules.media.router import router as media_router
    from app.modules.properties.panel import router as owner_panel_router
    from app.modules.properties.router import router as properties_router
    from app.modules.saved.router import router as saved_router
    from app.modules.alerts.router import router as alerts_router
    from app.modules.trust.router import moderation_router
    from app.modules.trust.router import router as reports_router

    return [
        identity_router,
        organizations_router,
        properties_router,
        owner_panel_router,
        conversations_router,
        viewings_router,
        media_router,
        geography_router,
        saved_router,
        alerts_router,
        reports_router,
        moderation_router,
        admin_router,
        admin_queues_router,
    ]


def phase1_workers() -> list[BackgroundWorker]:
    from app.modules.events.worker import worker as notification_worker
    from app.modules.alerts.worker import worker as alert_worker
    from app.modules.properties.freshness_worker import worker as freshness_worker

    return [
        BackgroundWorker(
            name="notifications",
            start=notification_worker.start,
            stop=notification_worker.stop,
            enabled=lambda: settings.notification_worker_enabled,
        ),
        # TASK-012: records `stale` and reminder events. Off by default; the
        # public rule never waits for it (see properties/freshness.py).
        BackgroundWorker(
            name="listing-freshness",
            start=freshness_worker.start,
            stop=freshness_worker.stop,
            enabled=lambda: settings.listing_freshness_worker_enabled,
        ),
        # TASK-014: new public listing episodes → saved-search matches →
        # deliveries (revalidated at send time) → inbox / email.
        BackgroundWorker(
            name="saved-search-alerts",
            start=alert_worker.start,
            stop=alert_worker.stop,
            enabled=lambda: settings.saved_search_worker_enabled,
        ),
    ]


def _json_safe(value):
    """Validation errors echo the rejected input. A NaN or ±Infinity there is
    not JSON, and FastAPI's default handler then fails while *reporting* the
    422 — the client gets a 500 for sending a bad number. Render them as text."""
    if isinstance(value, float) and not math.isfinite(value):
        return str(value)
    if isinstance(value, dict):
        return {k: _json_safe(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [_json_safe(v) for v in value]
    return value


async def _validation_error(request: Request, exc: RequestValidationError) -> JSONResponse:
    return JSONResponse(
        status_code=422, content={"detail": _json_safe(jsonable_encoder(exc.errors()))}
    )


def build_app(
    routers: Sequence[APIRouter], workers: Sequence[BackgroundWorker]
) -> FastAPI:
    """Assemble a FastAPI app from exactly the routers and workers given."""
    workers = tuple(workers)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        # SEC-02: refuse to start a production-like environment with weak or
        # default secrets. No-op in local/test by design.
        validate_security_config(settings)
        started: list[BackgroundWorker] = []
        # TD-01: Alembic migrations are the single schema source of truth.
        # Tests own their engine (conftest), so nothing here runs under test.
        if settings.env != "test":
            ensure_schema()
            # B5: a production role must not be able to rewrite the ledger.
            # The ledger is dormant, its tables and the guarantee are not.
            verify_ledger_privileges()
            # PR-002: nor change the schema or forge the revision/lineage that
            # the compatibility decision above trusts.
            verify_schema_privileges()
            for worker in workers:
                if worker.enabled():
                    worker.start()
                    started.append(worker)
        app.state.started_workers = tuple(w.name for w in started)
        yield
        for worker in started:
            worker.stop()

    used_tags: list[str] = []
    for router in routers:
        for tag in router.tags:
            if isinstance(tag, str) and tag not in used_tags:
                used_tags.append(tag)
    used_tags.append("ops")

    app = FastAPI(
        title="Homies API",
        version="0.4.0",
        description=(
            "Trust-first property marketplace — Phase 1A (long-term listings). "
            "This spec is generated from the implementation (code-first) and "
            "kept in sync by a CI drift-guard — see docs/api/README.md."
        ),
        openapi_tags=[{"name": t, "description": TAG_DESCRIPTIONS[t]} for t in used_tags],
        lifespan=lifespan,
    )
    app.state.worker_names = tuple(w.name for w in workers)
    app.add_exception_handler(RequestValidationError, _validation_error)  # type: ignore[arg-type]
    # PR-003: a database that cannot serve in time is a 503, not a 500.
    app.add_exception_handler(sa_exc.OperationalError, database_unavailable_handler)
    app.add_exception_handler(sa_exc.TimeoutError, database_unavailable_handler)

    @app.middleware("http")
    async def rate_limit_middleware(request: Request, call_next):
        """Perimeter control (SEC-01). Runs before routing/auth so that
        unauthenticated floods are rejected cheaply. It never grants access —
        passing the limiter still leaves every authn/authz check in place."""
        limiter.enabled = settings.rate_limit_enabled
        policy = resolve_policy(request.method, request.url.path)
        if policy is not None:
            address = client_ip(request, settings.trust_proxy_hops, settings.trusted_proxy_cidrs)
            key = f"{policy.name}:ip:{address}"
            allowed, retry_after = limiter.check(key, policy)
            if not allowed:
                return JSONResponse(
                    status_code=429,
                    content={"detail": "Too many requests"},
                    headers={"Retry-After": str(max(1, int(retry_after)))},
                )
        return await call_next(request)

    # Registered AFTER the rate limiter, which makes it the OUTER middleware:
    # Starlette applies them in reverse order of registration. Metrics must
    # observe throttled requests too, or a rate-limit storm would show up as a
    # drop in traffic rather than a spike in 429s.
    app.middleware("http")(http_metrics_middleware)
    # Outermost (PR-001): every request — throttled ones included — carries a
    # correlation id on its response and on every log record written for it.
    app.middleware("http")(request_id_middleware)

    for router in routers:
        app.include_router(router, prefix=API_V1)

    _add_ops_routes(app)
    return app


def _add_ops_routes(app: FastAPI) -> None:
    # PR-003 (closes PR-001RA RA-3): the ops endpoints are `async def`, so they
    # run on the event loop and never wait for a thread-pool token. Business
    # endpoints are sync and run in the pool; when the database stalls they can
    # occupy every token (each for at most the database deadlines), and the
    # probes and the scrape that report that stall must still answer. Nothing
    # here may block the loop: liveness and metrics are in-memory, readiness
    # awaits an async probe.
    @app.get("/healthz", tags=["ops"])
    async def healthz() -> dict:
        """Liveness. Deliberately checks nothing external — see app/core/health.py.

        A failing liveness probe restarts the container, so making this depend
        on the database would convert a database outage into a fleet-wide crash
        loop. Use /readyz to gate traffic.
        """
        return {"status": "ok", "env": settings.env}

    @app.get(
        "/readyz",
        tags=["ops"],
        responses={503: {"description": "A dependency is unavailable; do not route traffic here."}},
    )
    async def readyz(response: Response) -> dict:
        """Readiness. 503 pulls this instance from the load balancer without killing it."""
        db = await check_database_async()
        if not db.ok:
            response.status_code = 503
        return {
            "status": "ready" if db.ok else "not_ready",
            "env": settings.env,
            "checks": {
                "database": {
                    "ok": db.ok,
                    "latency_ms": db.latency_ms,
                    # Class name only — the message would carry the DSN (D-37).
                    **({"error": db.error} if db.error else {}),
                }
            },
        }

    @app.get("/metrics", tags=["ops"])
    async def metrics() -> Response:
        limiter = anyio.to_thread.current_default_thread_limiter()
        THREADPOOL_IN_USE.set(limiter.borrowed_tokens)
        THREADPOOL_TOTAL.set(limiter.total_tokens)
        return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


def create_phase1_app() -> FastAPI:
    """The Phase-1A application: the only composition a deployed process runs."""
    return build_app(phase1_routers(), phase1_workers())
