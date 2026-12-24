"""Viewings: when a flat can be seen, and who is coming (Domain Schema v1 §57–§60).

The provider says when viewings are possible — weekly windows and one-off
dates, in the listing's own time zone — and blocks out times it cannot. The
service turns that into concrete slots. A tenant requests one; the provider
confirms it, or it is confirmed at once if the listing takes instant bookings.

Two rules carry the weight:

* A request must be for a slot the provider actually offers. A viewing is a
  stranger at someone's door; the time is the provider's to set, not the
  requester's to invent.
* Capacity is checked where it can race. Two tenants confirming the last
  place in the same slot at the same moment would both see it free; the
  listing's settings row is locked for the check, so one of them waits and
  then sees it taken (§60 leaves overlap to the application transaction).

Times are stored as UTC instants. Local wall-clock times exist only in the
windows, and are resolved through the zone's own rules, so a window of 10:00
stays 10:00 across the change to and from summer time.

A slot is offered only if its local start time names exactly one instant
(founder decision 2026-09-24, TASK-002 §44). On the spring-forward night
02:00–02:59 in Warsaw does not exist, and on the fall-back night it exists
twice; neither is offered in Phase 1. A slot's real local end must also lie
inside its window (TASK-001 F-08).

Lifecycle transitions are conditional on the viewing's current state, read
under a row lock (TASK-001 F-06). Lock order, always:

    1. classified_offers (the listing, FOR SHARE — confirm, request; S4b)
    2. viewing_settings  (capacity for the listing — confirm, request)
    3. viewings          (the viewing being changed)

Confirm and request take them in that order. Decline, cancel and outcome take
only the viewing row, so none of them can wait on settings or the listing
while holding a viewing.

Moderation (TASK-015 S4b). A listing decision locks the listing FOR UPDATE,
then its conversations, then its viewings — so taking the listing FOR SHARE
first makes request and confirm wait for a decision in progress and then see
its outcome:

* a held listing confirms nothing (409 LISTING_HELD) and, being paused, takes
  no request (404, the existing public rule);
* a close-engagement decision cancels every future REQUESTED/CONFIRMED
  viewing; none can be requested or confirmed behind it. Such a viewing reads
  `cancelled_by_homies: true` (trust/effects.py).
"""

from bisect import bisect_left, bisect_right
from datetime import date, datetime, time, timedelta, timezone
from typing import Literal, cast
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, field_validator, model_validator
from sqlalchemy import func, or_, select, update
from sqlalchemy.engine import CursorResult
from sqlalchemy.orm import Session

from app.core.audit import audit
from app.core.db import get_db, lock_row
from app.core.security import get_current_user
from app.modules.engagement.display import FALLBACK_NAME, requester_names
from app.modules.engagement.models import (
    Viewing,
    ViewingBlackout,
    ViewingSettings,
    ViewingWindow,
)
from app.modules.events import facts
from app.modules.identity.models import User
from app.modules.properties import authority, freshness
from app.modules.properties.models import ClassifiedOffer
from app.modules.trust import effects, hold

LISTING_HELD = "LISTING_HELD"
# The same stable codes as a refused conversation start (engagement/router.py).
RECONTACT_BLOCKED = "RECONTACT_BLOCKED"
OWN_LISTING = "OWN_LISTING"
# Stable refusal codes (FE-003 BP-1): the client reads the "CODE: " prefix of
# `detail`, never the English text after it.
VIEWINGS_NOT_OFFERED = "VIEWINGS_NOT_OFFERED"
SLOT_NOT_OFFERED = "SLOT_NOT_OFFERED"
SLOT_FULL = "SLOT_FULL"
VIEWING_ALREADY_BOOKED = "VIEWING_ALREADY_BOOKED"
VIEWING_STATE_CONFLICT = "VIEWING_STATE_CONFLICT"
VIEWING_CHANGED = "VIEWING_CHANGED"
VIEWING_TIME_PASSED = "VIEWING_TIME_PASSED"
VIEWING_NOT_STARTED = "VIEWING_NOT_STARTED"
# BP-7: a viewing is called off only before it starts (04a §24).
VIEWING_STARTED = "VIEWING_STARTED"


def _conflict(code: str, message: str) -> HTTPException:
    return HTTPException(status.HTTP_409_CONFLICT, f"{code}: {message}")


def _state_conflict(viewing_status: str) -> HTTPException:
    return _conflict(VIEWING_STATE_CONFLICT, f"the viewing is {viewing_status}")


# OpenAPI: the stable 409 codes of each viewing write.
_TRANSITION_409 = ("`VIEWING_STATE_CONFLICT` (not in a state this action applies to); "
                   "`VIEWING_CHANGED` (defensive: the version compare-and-set found a "
                   "concurrent change — re-read; normally prevented by the row lock)")

router = APIRouter(tags=["viewings"])

HELD = ("REQUESTED", "CONFIRMED")
MAX_SLOT_DAYS = 31
# Read transport/work ceilings, not new schedule or booking domain constraints.
MAX_SLOT_START_AHEAD_DAYS = 366
MAX_SLOT_WINDOWS = 2000
MAX_SLOT_BLACKOUTS = 2000
MAX_SLOT_BOOKINGS = 10000
MAX_SLOT_CANDIDATES = 100000


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _aware(value: datetime) -> datetime:
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


# --- schemas ------------------------------------------------------------------


class SettingsIn(BaseModel):
    booking_mode: Literal["INSTANT_BOOKING", "REQUEST_APPROVAL"] = "REQUEST_APPROVAL"
    timezone: str = "Europe/Warsaw"
    duration_minutes: int = Field(default=30, ge=10, le=240)
    minimum_notice_minutes: int = Field(default=120, ge=0, le=60 * 24 * 14)
    buffer_before_minutes: int = Field(default=0, ge=0, le=240)
    buffer_after_minutes: int = Field(default=0, ge=0, le=240)
    max_concurrent_bookings: int = Field(default=1, ge=1, le=20)
    enabled: bool = True

    @field_validator("timezone")
    @classmethod
    def real_zone(cls, v: str) -> str:
        """An IANA name, never an offset: "UTC+1" is wrong half the year in
        Poland, and every slot would be an hour off from April to October."""
        try:
            ZoneInfo(v)
        except (ZoneInfoNotFoundError, ValueError):
            raise ValueError("timezone must be an IANA zone such as Europe/Warsaw") from None
        return v


class SettingsOut(SettingsIn):
    listing_id: str


class WindowIn(BaseModel):
    window_type: Literal["WEEKLY", "ONE_OFF"]
    weekday: int | None = Field(default=None, ge=0, le=6)
    local_date: date | None = None
    local_start_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    local_end_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    valid_from: date | None = None
    valid_until: date | None = None

    @model_validator(mode="after")
    def shape(self):
        if self.valid_from is not None and self.valid_until is not None and self.valid_until < self.valid_from:
            raise ValueError("valid_until must be on or after valid_from")
        if self.local_end_time <= self.local_start_time:
            raise ValueError("local_end_time must be after local_start_time")
        if self.window_type == "WEEKLY" and (self.weekday is None or self.local_date):
            raise ValueError("a WEEKLY window needs a weekday and no date")
        if self.window_type == "ONE_OFF" and (self.local_date is None or self.weekday is not None):
            raise ValueError("a ONE_OFF window needs a date and no weekday")
        return self


class WindowOut(BaseModel):
    id: str
    window_type: str
    weekday: int | None
    local_date: date | None
    local_start_time: str
    local_end_time: str


class BlackoutIn(BaseModel):
    starts_at: datetime
    ends_at: datetime
    reason: str | None = Field(default=None, max_length=200)

    @model_validator(mode="after")
    def order(self):
        if self.ends_at <= self.starts_at:
            raise ValueError("ends_at must be after starts_at")
        return self


class ViewingSlotsOut(BaseModel):
    """The derived offered viewing slots of a listing (FE-003 BP-2).

    Only the derived contract: no windows, blackouts, capacity, buffers,
    notice or booking mode. `slots` are UTC instants; a request names one of
    them exactly. `timezone` is the listing's viewing-settings IANA zone, the
    one the provider's windows are written in — the zone to show the slots
    in. Both `duration_minutes` and `timezone` are null when the listing has
    no viewing settings: there is no authoritative value to give."""

    slots: list[datetime] = Field(description="Offered slot start instants (UTC).")
    duration_minutes: int | None = Field(
        description="Length of each slot in minutes; null when the listing has no "
                    "viewing settings.")
    timezone: str | None = Field(
        description="IANA time zone of the listing's viewing settings (e.g. Europe/Warsaw) "
                    "to show the slots in; null when the listing has no viewing settings.")


class ViewingRequest(BaseModel):
    starts_at: datetime
    attendee_count: int = Field(default=1, ge=1, le=10)
    note: str | None = Field(default=None, max_length=1000)


class ViewingOut(BaseModel):
    id: str
    listing_id: str
    starts_at: datetime
    ends_at: datetime
    status: str
    attendee_count: int
    # CANCELLED by a Homies moderation decision (close engagement), not by
    # either side. Never a reason: the requester is not told why.
    cancelled_by: Literal["REQUESTER", "PROVIDER", "HOMIES"] | None = Field(
        default=None, description="Immutable cancellation source. Null for non-cancelled "
        "viewings and historical cancellations whose actor cannot be proven.")
    cancelled_by_homies: bool = False

    model_config = {"from_attributes": True}


class ProviderViewingOut(ViewingOut):
    requester_display_name: str
    requester_user_id: str
    requester_note: str | None


class OutcomeIn(BaseModel):
    outcome: Literal["COMPLETED", "NO_SHOW"]


# --- access -------------------------------------------------------------------


def _listing(db: Session, listing_id: str) -> ClassifiedOffer:
    offer = db.scalar(select(ClassifiedOffer).where(ClassifiedOffer.id == listing_id)
                      .execution_options(populate_existing=True))
    if offer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Offer not found")
    return offer


def _shared_listing(db: Session, listing_id: str) -> ClassifiedOffer:
    """The listing as committed now, FOR SHARE: the first lock of request and
    confirm (see the module docstring)."""
    offer = lock_row(db, ClassifiedOffer, listing_id, shared=True)
    if offer is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Offer not found")
    return offer


def _outs(db: Session, viewings: list[Viewing], model=None) -> list:
    """Viewings as responses, with the compatibility boolean from durable attribution."""
    model = model or ViewingOut
    by_homies = effects.cancelled_by_homies(db, viewings)
    names = requester_names(db, (v.requester_user_id for v in viewings)) \
        if model is ProviderViewingOut else {}
    return [model.model_validate({
        **{c: getattr(v, c) for c in model.model_fields
           if c not in {"cancelled_by_homies", "requester_display_name"}},
        "cancelled_by_homies": v.id in by_homies,
        **({"requester_display_name": names.get(v.requester_user_id, FALLBACK_NAME)}
           if model is ProviderViewingOut else {}),
    }) for v in viewings]


def _provider_listing(db: Session, user: User, listing_id: str) -> ClassifiedOffer:
    offer = _listing(db, listing_id)
    if not authority.can_act(db, user.id, offer.property_id, "MANAGE_VIEWINGS", verified=True):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Offer not found")
    return offer


def _is_provider(db: Session, user: User, offer: ClassifiedOffer) -> bool:
    return authority.can_act(db, user.id, offer.property_id, "MANAGE_VIEWINGS", verified=True)


# --- slots --------------------------------------------------------------------


def _hm(value: str):
    hours, minutes = value.split(":")
    return int(hours), int(minutes)


def _windows_for(windows: list[ViewingWindow], day: date) -> list[ViewingWindow]:
    out = []
    for w in windows:
        if w.valid_from and day < w.valid_from:
            continue
        if w.valid_until and day > w.valid_until:
            continue
        if w.window_type == "WEEKLY" and w.weekday == day.weekday():
            out.append(w)
        elif w.window_type == "ONE_OFF" and w.local_date == day:
            out.append(w)
    return out


def _held_overlapping(db: Session, listing_id: str, start: datetime, end: datetime,
                      statuses=("CONFIRMED",), exclude_id: str | None = None) -> int:
    query = select(func.count()).select_from(Viewing).where(
        Viewing.listing_id == listing_id,
        Viewing.status.in_(statuses),
        Viewing.starts_at < end,
        Viewing.ends_at > start,
    )
    if exclude_id:
        query = query.where(Viewing.id != exclude_id)
    return db.scalar(query) or 0


def unique_instant(wall: datetime, zone: ZoneInfo) -> datetime | None:
    """The one UTC instant a local wall time names, or None.

    `wall.replace(tzinfo=zone)` alone always yields *some* instant: a time in
    the spring-forward gap silently becomes the hour after, and one in the
    fall-back overlap silently picks the first occurrence. Both folds are
    resolved; if they disagree, the wall time is not a single instant.
    """
    first = wall.replace(tzinfo=zone, fold=0)
    second = wall.replace(tzinfo=zone, fold=1)
    if first.utcoffset() != second.utcoffset():
        return None
    instant = first.astimezone(timezone.utc)
    # Round trip: the instant, shown in the zone, is the wall time we started from.
    if instant.astimezone(zone).replace(tzinfo=None) != wall:
        return None
    return instant


def slots(db: Session, settings: ViewingSettings, first: date, days: int) -> list[datetime]:
    """Offered starts, with at most three SQL queries regardless of candidates.

    Count intersecting intervals as starts before the end minus ends at/before
    the start. This is exactly the previous strict SQL overlap predicate, not
    peak simultaneous occupancy (which would change capacity semantics).
    Limits refuse the whole computation; a partial list would be misleading.
    """
    if not settings.enabled:
        return []
    zone = ZoneInfo(settings.timezone)
    step = timedelta(minutes=settings.duration_minutes)
    earliest = _now() + timedelta(minutes=settings.minimum_notice_minutes)
    last = first + timedelta(days=days - 1)
    windows = list(db.scalars(select(ViewingWindow).where(
        ViewingWindow.listing_id == settings.listing_id,
        or_(ViewingWindow.valid_from.is_(None), ViewingWindow.valid_from <= last),
        or_(ViewingWindow.valid_until.is_(None), ViewingWindow.valid_until >= first),
        or_(ViewingWindow.window_type == "WEEKLY",
            ViewingWindow.local_date.between(first, last)),
    ).limit(MAX_SLOT_WINDOWS + 1)))
    if len(windows) > MAX_SLOT_WINDOWS:
        raise _availability_busy()
    # Every viewing, booked or candidate, keeps its buffers clear. Two such
    # padded intervals overlap exactly when the candidate, widened by BOTH
    # buffers on each side, overlaps the booked viewing as stored. Widening the
    # candidate by its own buffers only would miss the booked viewing's
    # after-buffer and offer the slot straight after it.
    clearance = timedelta(
        minutes=settings.buffer_before_minutes + settings.buffer_after_minutes
    )

    candidates: set[datetime] = set()
    examined = 0
    for offset in range(days):
        day = first + timedelta(days=offset)
        for w in _windows_for(windows, day):
            sh, sm = _hm(w.local_start_time.strftime("%H:%M"))
            eh, em = _hm(w.local_end_time.strftime("%H:%M"))
            # Walk the window in wall-clock time; resolve each start separately.
            cursor = datetime.combine(day, time(sh, sm))
            window_end = datetime.combine(day, time(eh, em))
            while cursor + step <= window_end:
                examined += 1
                if examined > MAX_SLOT_CANDIDATES:
                    raise _availability_busy()
                wall = cursor
                cursor += step
                start = unique_instant(wall, zone)
                if start is None:
                    continue  # nonexistent or ambiguous local time: not offered
                end = start + step
                # The real end, on the clock the provider reads, must be
                # inside the window: across a clock change a 60-minute slot
                # can end an hour later on the wall than it began + 60.
                if end.astimezone(zone).replace(tzinfo=None) > window_end:
                    continue
                if start < earliest:
                    continue
                candidates.add(start)
    if not candidates:
        return []
    ordered = sorted(candidates)
    blackouts = list(db.execute(select(ViewingBlackout.starts_at, ViewingBlackout.ends_at).where(
        ViewingBlackout.listing_id == settings.listing_id,
        ViewingBlackout.starts_at < ordered[-1] + step,
        ViewingBlackout.ends_at > ordered[0],
    ).limit(MAX_SLOT_BLACKOUTS + 1)))
    if len(blackouts) > MAX_SLOT_BLACKOUTS:
        raise _availability_busy()
    blackout_starts = sorted(_aware(b.starts_at) for b in blackouts)
    blackout_ends = sorted(_aware(b.ends_at) for b in blackouts)
    offered = [start for start in ordered
               if bisect_left(blackout_starts, start + step)
               - bisect_right(blackout_ends, start) == 0]
    if not offered:
        return []
    bookings = list(db.execute(select(Viewing.starts_at, Viewing.ends_at).where(
        Viewing.listing_id == settings.listing_id, Viewing.status == "CONFIRMED",
        Viewing.starts_at < offered[-1] + step + clearance,
        Viewing.ends_at > offered[0] - clearance,
    ).limit(MAX_SLOT_BOOKINGS + 1)))
    if len(bookings) > MAX_SLOT_BOOKINGS:
        raise _availability_busy()
    booking_starts = sorted(_aware(b.starts_at) for b in bookings)
    booking_ends = sorted(_aware(b.ends_at) for b in bookings)
    return [start for start in offered
            if bisect_left(booking_starts, start + step + clearance)
            - bisect_right(booking_ends, start - clearance) < settings.max_concurrent_bookings]


def _availability_busy() -> HTTPException:
    return HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE,
                         "Viewing availability temporarily unavailable", headers={"Retry-After": "1"})


def _settings(db: Session, listing_id: str, lock: bool = False) -> ViewingSettings | None:
    query = select(ViewingSettings).where(ViewingSettings.listing_id == listing_id)
    if lock:
        query = query.with_for_update()
    return db.scalar(query)


# --- provider configuration ---------------------------------------------------


@router.put("/classifieds/{listing_id}/viewing-settings", response_model=SettingsOut)
def put_settings(listing_id: str, body: SettingsIn, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    _provider_listing(db, user, listing_id)
    current = _settings(db, listing_id, lock=True)
    _provider_listing(db, user, listing_id)  # A settings-row wait may outlive authority.
    if current is None:
        current = ViewingSettings(listing_id=listing_id)
        db.add(current)
    else:
        current.version += 1
    for field, value in body.model_dump().items():
        setattr(current, field, value)
    db.commit()
    return SettingsOut(listing_id=listing_id, **body.model_dump())


class ScheduleOut(BaseModel):
    """The provider's own schedule: null settings mean viewings are not offered."""

    settings: SettingsOut | None
    windows: list[WindowOut]


def _window_out(w: ViewingWindow) -> WindowOut:
    return WindowOut(id=w.id, window_type=w.window_type, weekday=w.weekday, local_date=w.local_date,
                     local_start_time=w.local_start_time.strftime("%H:%M"),
                     local_end_time=w.local_end_time.strftime("%H:%M"))


@router.get("/classifieds/{listing_id}/viewing-schedule", response_model=ScheduleOut)
def get_schedule(listing_id: str, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    """Settings and windows as the provider wrote them (OWN-001)."""
    _provider_listing(db, user, listing_id)
    current = _settings(db, listing_id)
    return ScheduleOut(
        settings=None if current is None else SettingsOut(
            listing_id=listing_id, **{k: getattr(current, k) for k in SettingsIn.model_fields}),
        windows=[_window_out(w) for w in db.scalars(
            select(ViewingWindow).where(ViewingWindow.listing_id == listing_id)
            .order_by(ViewingWindow.weekday, ViewingWindow.local_date, ViewingWindow.local_start_time))])


@router.delete("/classifieds/{listing_id}/viewing-windows/{window_id}", status_code=204)
def delete_window(listing_id: str, window_id: str, user: User = Depends(get_current_user),
                  db: Session = Depends(get_db)):
    """Stop offering these hours. Viewings already requested or confirmed stay."""
    _provider_listing(db, user, listing_id)
    window = db.get(ViewingWindow, window_id)
    if window is None or window.listing_id != listing_id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Window not found")
    db.delete(window)
    db.commit()


@router.post("/classifieds/{listing_id}/viewing-windows", response_model=WindowOut,
             status_code=201)
def add_window(listing_id: str, body: WindowIn, user: User = Depends(get_current_user),
               db: Session = Depends(get_db)):
    from datetime import time as clock

    _provider_listing(db, user, listing_id)
    sh, sm = _hm(body.local_start_time)
    eh, em = _hm(body.local_end_time)
    window = ViewingWindow(
        listing_id=listing_id, window_type=body.window_type, weekday=body.weekday,
        local_date=body.local_date, local_start_time=clock(sh, sm),
        local_end_time=clock(eh, em), valid_from=body.valid_from, valid_until=body.valid_until,
    )
    db.add(window)
    db.commit()
    return WindowOut(id=window.id, window_type=window.window_type, weekday=window.weekday,
                     local_date=window.local_date, local_start_time=body.local_start_time,
                     local_end_time=body.local_end_time)


@router.post("/classifieds/{listing_id}/viewing-blackouts", status_code=201)
def add_blackout(listing_id: str, body: BlackoutIn, user: User = Depends(get_current_user),
                 db: Session = Depends(get_db)):
    _provider_listing(db, user, listing_id)
    blackout = ViewingBlackout(listing_id=listing_id, starts_at=body.starts_at,
                               ends_at=body.ends_at, reason=body.reason)
    db.add(blackout)
    db.commit()
    return {"id": blackout.id}


# --- slots and requests -------------------------------------------------------


@router.get(
    "/classifieds/{listing_id}/viewing-slots", response_model=ViewingSlotsOut,
    responses={404: {"description": "No public listing with this id."},
               422: {"description": "days must be 1–31; start must be today through 366 days "
                                    "ahead, in the schedule's timezone (UTC without settings)."},
               429: {"description": "Public viewing-slot IP budget exhausted; Retry-After."},
               503: {"description": "Availability work budget exceeded; retry later. "
                                    "No partial availability is returned. Retry-After."}},
)
def list_slots(listing_id: str, start: date | None = None,
               days: int = Query(default=14, ge=1, le=MAX_SLOT_DAYS),
               db: Session = Depends(get_db)):
    """Public derived availability only; reads do not reserve a place.

    This same public projection is returned whether or not credentials were
    sent. Booking/configuration endpoints continue requiring authentication.
    """
    offer = _listing(db, listing_id)
    if not freshness.is_public(offer, freshness.db_now(db)):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Offer not found")
    settings = _settings(db, listing_id)
    today = _now().astimezone(ZoneInfo(settings.timezone) if settings else timezone.utc).date()
    first = start or today
    if first < today or first > today + timedelta(days=MAX_SLOT_START_AHEAD_DAYS):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT,
                            "start must be today through 366 days ahead")
    if settings is None:
        return ViewingSlotsOut(slots=[], duration_minutes=None, timezone=None)
    return ViewingSlotsOut(slots=slots(db, settings, first, days),
                           duration_minutes=settings.duration_minutes,
                           timezone=settings.timezone)


@router.post(
    "/classifieds/{listing_id}/viewings", response_model=ViewingOut, status_code=201,
    responses={
        404: {"description": "No public listing with this id."},
        409: {"description": "Stable codes: `OWN_LISTING`; `RECONTACT_BLOCKED` (G-14); "
                             "`VIEWINGS_NOT_OFFERED` (the listing takes no viewings: no or "
                             "disabled viewing settings); `SLOT_NOT_OFFERED` (not one of the "
                             "derived offered slots now — taken, too soon, blacked out or "
                             "never offered); `VIEWING_ALREADY_BOOKED` (the caller already "
                             "has a future viewing of this listing)."},
    },
)
def request_viewing(listing_id: str, body: ViewingRequest,
                    user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    offer = _shared_listing(db, listing_id)
    if not freshness.is_public(offer, freshness.db_now(db)):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Offer not found")
    if authority.can_act(db, user.id, offer.property_id, "MANAGE_VIEWINGS", verified=False):
        raise _conflict(OWN_LISTING, "this is your own listing")
    # F6 (founder/GPT, 2026-10-04; extends G-14): a requester whose
    # conversation Homies restricted cannot route around it by requesting a
    # viewing for the same publication generation; a republish lifts it, as for
    # conversations. Read after the listing lock: a restriction committed
    # before this point is seen; one committing later orders after this
    # request, exactly like a viewing that already existed at the decision.
    if hold.recontact_blocked(db, offer.id, user.id, offer.public_generation):
        raise HTTPException(status.HTTP_409_CONFLICT,
                            f"{RECONTACT_BLOCKED}: Homies closed your conversation about this "
                            "listing; a viewing is not possible for this publication")
    # Locked: capacity is read and then relied on, and two requests for the
    # last place must not both read it free.
    settings = _settings(db, listing_id, lock=True)
    # Disabled settings offer no slot at all (`slots`), so they are the same
    # refusal as no settings: the listing takes no viewings.
    if settings is None or not settings.enabled:
        raise _conflict(VIEWINGS_NOT_OFFERED, "this listing takes no viewings yet")

    starts_at = _aware(body.starts_at).astimezone(timezone.utc)
    local_day = starts_at.astimezone(ZoneInfo(settings.timezone)).date()
    if starts_at not in slots(db, settings, local_day, 1):
        raise _conflict(SLOT_NOT_OFFERED, "that time is not an offered slot")

    already = db.scalar(select(Viewing.id).where(
        Viewing.listing_id == listing_id, Viewing.requester_user_id == user.id,
        Viewing.status.in_(HELD), Viewing.ends_at > _now()))
    if already is not None:
        raise _conflict(VIEWING_ALREADY_BOOKED, "you already have a viewing of this flat booked")

    instant = settings.booking_mode == "INSTANT_BOOKING"
    viewing = Viewing(
        listing_id=listing_id, requester_user_id=user.id, starts_at=starts_at,
        ends_at=starts_at + timedelta(minutes=settings.duration_minutes),
        status="CONFIRMED" if instant else "REQUESTED",
        attendee_count=body.attendee_count, requester_note=body.note,
        responded_at=_now() if instant else None,
    )
    db.add(viewing)
    db.flush()
    audit(db, actor=user.id, action="viewing.requested", entity_type="viewing",
          entity_id=viewing.id)
    facts.viewing_requested(db, viewing, settings.booking_mode)
    db.commit()
    return viewing


def _locked(db: Session, viewing_id: str) -> Viewing:
    """The viewing as committed now, locked for the rest of the transaction."""
    viewing = db.scalar(
        select(Viewing).where(Viewing.id == viewing_id).with_for_update()
        .execution_options(populate_existing=True)
    )
    if viewing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Viewing not found")
    return viewing


def _transition(db: Session, viewing: Viewing, allowed_from: tuple[str, ...],
                **values) -> None:
    """Move the viewing on only from a state it is in now, at the version
    read under the lock. Anything else is a conflict, never an overwrite."""
    if viewing.status not in allowed_from:
        raise _state_conflict(viewing.status)
    result = cast(CursorResult, db.execute(
        update(Viewing)
        .where(Viewing.id == viewing.id, Viewing.status.in_(allowed_from),
               Viewing.version == viewing.version)
        .values(**values, version=Viewing.version + 1)
        .execution_options(synchronize_session=False)
    ))
    if result.rowcount != 1:
        db.rollback()
        raise _conflict(VIEWING_CHANGED, "the viewing was changed meanwhile")
    db.refresh(viewing)


def _viewing_for(db: Session, user: User, viewing_id: str) -> tuple[Viewing, bool]:
    """(viewing, caller_is_provider). 404 for anyone who is neither side."""
    viewing = db.get(Viewing, viewing_id)
    if viewing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Viewing not found")
    offer = _listing(db, viewing.listing_id)
    provider = _is_provider(db, user, offer)
    if not provider and viewing.requester_user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Viewing not found")
    return viewing, provider


def _respond(db: Session, user: User, viewing_id: str, confirm: bool) -> Viewing:
    viewing, provider = _viewing_for(db, user, viewing_id)
    if not provider:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Viewing not found")
    if confirm:
        # A held listing confirms no viewing (Phase A §11). The head is read
        # under the listing lock every listing decision is written under.
        _shared_listing(db, viewing.listing_id)
        if hold.listing_held(db, viewing.listing_id):
            raise HTTPException(status.HTTP_409_CONFLICT,
                                f"{LISTING_HELD}: the listing is under moderation review")
    settings = _settings(db, viewing.listing_id, lock=True) if confirm else None
    # Re-read under the row lock: a cancel may have committed while we waited
    # for the settings lock (TASK-001 F-06).
    viewing = _locked(db, viewing_id)
    _provider_listing(db, user, viewing.listing_id)
    if viewing.status != "REQUESTED":
        raise _state_conflict(viewing.status)
    if confirm:
        if _aware(viewing.starts_at) <= _now():
            raise _conflict(VIEWING_TIME_PASSED, "that viewing time has passed")
        capacity = settings.max_concurrent_bookings if settings else 1
        clearance = timedelta(minutes=(
            settings.buffer_before_minutes + settings.buffer_after_minutes) if settings else 0)
        taken = _held_overlapping(db, viewing.listing_id,
                                  _aware(viewing.starts_at) - clearance,
                                  _aware(viewing.ends_at) + clearance, exclude_id=viewing.id)
        if taken >= capacity:
            raise _conflict(SLOT_FULL, "that slot is already full")
    _transition(db, viewing, ("REQUESTED",),
                status="CONFIRMED" if confirm else "DECLINED", responded_at=_now(),
                confirmed_by_user_id=user.id if confirm else None)
    audit(db, actor=user.id, action=f"viewing.{viewing.status.lower()}",
          entity_type="viewing", entity_id=viewing.id)
    facts.viewing_responded(db, viewing)
    db.commit()
    return viewing


@router.post(
    "/viewings/{viewing_id}/confirm", response_model=ViewingOut,
    responses={
        404: {"description": "No viewing this account provides."},
        409: {"description": "Stable codes: `LISTING_HELD` (under moderation review); "
                             "`VIEWING_TIME_PASSED`; `SLOT_FULL` (capacity taken); "
                             + _TRANSITION_409 + "."},
    },
)
def confirm(viewing_id: str, user: User = Depends(get_current_user),
            db: Session = Depends(get_db)):
    return _respond(db, user, viewing_id, confirm=True)


@router.post(
    "/viewings/{viewing_id}/decline", response_model=ViewingOut,
    responses={404: {"description": "No viewing this account provides."},
               409: {"description": "Stable codes: " + _TRANSITION_409 + "."}},
)
def decline(viewing_id: str, user: User = Depends(get_current_user),
            db: Session = Depends(get_db)):
    return _respond(db, user, viewing_id, confirm=False)


@router.post(
    "/viewings/{viewing_id}/cancel", response_model=ViewingOut,
    responses={404: {"description": "No viewing this account is a side of."},
               409: {"description": "Stable codes: `VIEWING_STARTED` (the viewing has "
                                    "started — from its start time on, neither side can "
                                    "cancel); " + _TRANSITION_409 + "."}},
)
def cancel(viewing_id: str, user: User = Depends(get_current_user),
           db: Session = Depends(get_db)):
    """Either side may call it off before it happens (BP-7, 04a §24): from the
    moment it starts, neither can. The state is checked first, so a finished
    viewing still answers VIEWING_STATE_CONFLICT. The time is decided under
    the row lock on the database clock (04a §20): one decision instant, used
    for the check, the row's `cancelled_at` and the fact alike."""
    _viewing_for(db, user, viewing_id)
    viewing = _locked(db, viewing_id)
    _viewing_for(db, user, viewing_id)
    if viewing.status not in HELD:
        raise _state_conflict(viewing.status)
    decision_now = freshness.db_now(db)
    if _aware(viewing.starts_at) <= decision_now:
        raise _conflict(VIEWING_STARTED, "the viewing has already started")
    prior = viewing.status
    # The requester remains the requester even if they also manage this listing.
    source = "REQUESTER" if viewing.requester_user_id == user.id else "PROVIDER"
    _transition(db, viewing, HELD, status="CANCELLED", cancelled_at=decision_now,
                cancelled_by=source)
    audit(db, actor=user.id, action="viewing.cancelled", entity_type="viewing",
          entity_id=viewing.id)
    # The requester is the requester even when they also manage the listing.
    facts.viewing_cancelled(
        db, viewing_id=viewing.id, listing_id=viewing.listing_id, prior_status=prior,
        cancelled_by=source,
        cancelled_at=freshness.canonical_instant(decision_now))
    db.commit()
    return viewing


@router.post(
    "/viewings/{viewing_id}/outcome", response_model=ViewingOut,
    responses={404: {"description": "No viewing this account provides."},
               409: {"description": "Stable codes: `VIEWING_NOT_STARTED`; "
                                    + _TRANSITION_409 + "."}},
)
def record_outcome(viewing_id: str, body: OutcomeIn, user: User = Depends(get_current_user),
                   db: Session = Depends(get_db)):
    """What happened, recorded by the provider once the time has come."""
    viewing, provider = _viewing_for(db, user, viewing_id)
    if not provider:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Viewing not found")
    viewing = _locked(db, viewing_id)
    _provider_listing(db, user, viewing.listing_id)
    if viewing.status != "CONFIRMED":
        raise _state_conflict(viewing.status)
    if _aware(viewing.starts_at) > _now():
        raise _conflict(VIEWING_NOT_STARTED, "the viewing has not happened yet")
    _transition(db, viewing, ("CONFIRMED",), status=body.outcome, completed_at=_now())
    facts.viewing_outcome_recorded(db, viewing)
    db.commit()
    return viewing


@router.get("/classifieds/{listing_id}/viewings", response_model=list[ProviderViewingOut])
def provider_viewings(listing_id: str, user: User = Depends(get_current_user),
                      db: Session = Depends(get_db)):
    _provider_listing(db, user, listing_id)
    return _outs(db, list(db.scalars(select(Viewing).where(Viewing.listing_id == listing_id)
                                     .order_by(Viewing.starts_at))), ProviderViewingOut)


@router.get("/me/viewings", response_model=list[ViewingOut])
def my_viewings(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return _outs(db, list(db.scalars(select(Viewing).where(Viewing.requester_user_id == user.id)
                                     .order_by(Viewing.starts_at))))

