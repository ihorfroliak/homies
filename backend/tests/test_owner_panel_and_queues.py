"""OWN-001 owner panel and ADM-001 work queues: who may see and change what."""

import io

import pytest
from PIL import Image

from app.core.audit import AuditLog
from tests.conftest import TestingSession, admin_login, auth, last_code, register_and_login

TITLE = "Kawalerka przy parku"


def new_person(client, email):
    """Someone who came in with a code: a guest, no password, no listing rights."""
    client.post("/v1/auth/code/start", json={"email": email})
    return client.post("/v1/auth/code/confirm",
                       json={"email": email, "code": last_code()}).json()["access_token"]


def ok(response, *codes):
    assert response.status_code in (codes or (200, 201, 204)), response.text
    return response.json() if response.content else None


def draft(client, token, name=("Anna", "Nowak")):
    ok(client.post("/v1/me/host", headers=auth(token)))
    if name:
        ok(client.put("/v1/me/legal-identity", headers=auth(token),
                      json={"legal_first_name": name[0], "legal_last_name": name[1]}))
    prop = ok(client.post("/v1/properties", headers=auth(token), json={
        "category": "APARTMENT", "city": "Kraków", "address": "ul. Parkowa 7", "unit_number": "12",
        "postcode": "30-001", "area_m2": 30, "rooms": 1}))
    offer = ok(client.post(f"/v1/properties/{prop['id']}/classifieds", headers=auth(token), json={
        "title": TITLE, "rent_amount": 200000, "open_ended": True}))
    return prop["id"], offer["id"]


def photo(client, token, prop):
    out = io.BytesIO()
    Image.new("RGB", (640, 480), (200, 180, 160)).save(out, "JPEG")
    return ok(client.post(f"/v1/properties/{prop}/media?rights_declared=true", content=out.getvalue(),
                          headers={**auth(token), "content-type": "image/jpeg"}))["id"]


def mine(client, token, offer):
    return next(o for o in ok(client.get("/v1/me/classifieds", headers=auth(token))) if o["id"] == offer)


@pytest.fixture
def owner(client):
    return new_person(client, "wlasciciel@example.com")


@pytest.fixture
def admin(client):
    return admin_login(client)


def test_a_person_from_a_code_to_a_published_flat_with_a_photo(client, owner, admin):
    """The whole path a real owner and the team walk, through the API only."""
    assert client.post("/v1/properties", headers=auth(owner), json={}).status_code == 403
    prop, offer = draft(client, owner)
    asset = photo(client, owner, prop)
    assert client.post(f"/v1/classifieds/{offer}/publish", headers=auth(owner)).status_code == 403

    assert ok(client.get("/v1/admin/work", headers=auth(admin))) == {
        "ownership_claims": 1, "photos": 1, "moderation_targets": 0}
    assert client.get("/v1/admin/work", headers=auth(owner)).status_code == 403
    claims = ok(client.get("/v1/admin/property-authorities", headers=auth(admin)))
    claim = claims["items"][0]
    assert claims["total"] == 1
    assert (claim["holder_name"], claim["unit_number"]) == ("Anna Nowak", "12")
    assert "Parkowa 7" in claim["address"] and "Kraków" in claim["address"]
    assert claim["account_email"] == "wlasciciel@example.com"
    assert [x["title"] for x in claim["listings"]] == [TITLE]
    ok(client.post(f"/v1/admin/property-authorities/{claim['id']}/verify", headers=auth(admin)))

    waiting = ok(client.get("/v1/admin/media", headers=auth(admin)))
    assert [p["id"] for p in waiting["items"]] == [asset]
    ok(client.post(f"/v1/admin/media/{asset}/approve", headers=auth(admin)))
    assert ok(client.get("/v1/admin/media", headers=auth(admin)))["total"] == 0

    ok(client.post(f"/v1/classifieds/{offer}/media", headers=auth(owner),
                   json={"media_asset_id": asset, "is_cover": True}))
    ok(client.post(f"/v1/classifieds/{offer}/publish", headers=auth(owner)))
    assert len(ok(client.get(f"/v1/classifieds/{offer}"))["media"]) == 1


def test_becoming_a_host_repeats_safely_and_grants_nothing_else(client, owner, admin):
    first = ok(client.post("/v1/me/host", headers=auth(owner)))
    assert first["role"] == ok(client.post("/v1/me/host", headers=auth(owner)))["role"] == "host"
    assert client.get("/v1/admin/media", headers=auth(owner)).status_code == 403
    assert client.post("/v1/me/host", headers=auth(admin)).status_code == 409


def test_content_is_edited_against_the_version_seen(client, owner):
    _, offer = draft(client, owner)
    seen = mine(client, owner, offer)["version"]
    body = {"expected_version": seen, "title": "Nowy tytuł", "description": "Cicha ulica."}
    assert ok(client.put(f"/v1/classifieds/{offer}/content", headers=auth(owner), json=body))["title"] == "Nowy tytuł"
    stale = client.put(f"/v1/classifieds/{offer}/content", headers=auth(owner),
                       json={**body, "title": "Stary"})
    assert stale.status_code == 409
    assert mine(client, owner, offer)["title"] == "Nowy tytuł"


def test_strangers_neither_edit_nor_see_unapproved_photos(client, owner):
    prop, offer = draft(client, owner)
    asset = photo(client, owner, prop)
    url = f"/v1/properties/{prop}/media/{asset}/content"
    seen = client.get(url, headers=auth(owner))
    assert seen.status_code == 200 and seen.headers["cache-control"] == "private, no-store"
    assert client.get(url).status_code == 401
    other = register_and_login(client, "obcy@example.com", "host")
    assert client.get(url, headers=auth(other)).status_code == 404
    assert client.put(f"/v1/classifieds/{offer}/content", headers=auth(other), json={
        "expected_version": 1, "title": "Przejęte", "description": ""}).status_code == 404
    # A property of one's own does not open somebody else's photo.
    other_prop, _ = draft(client, other, name=None)
    assert client.get(f"/v1/properties/{other_prop}/media/{asset}/content",
                      headers=auth(other)).status_code == 404


def test_a_rejected_claim_keeps_the_draft_and_can_be_verified_later(client, owner, admin):
    _, offer = draft(client, owner)
    claim = ok(client.get("/v1/admin/property-authorities", headers=auth(admin)))["items"][0]["id"]
    url = f"/v1/admin/property-authorities/{claim}"
    ok(client.post(f"{url}/reject", headers=auth(admin), json={"reason": "Inne nazwisko w księdze"}))
    assert ok(client.get("/v1/admin/property-authorities", headers=auth(admin)))["total"] == 0
    assert mine(client, owner, offer)["status"] == "draft"
    own = ok(client.get("/v1/properties", headers=auth(owner)))[0]["authorities"][0]
    assert own["verification_state"] == "REJECTED" and "Inne nazwisko" not in str(own)
    assert client.post(f"/v1/classifieds/{offer}/publish", headers=auth(owner)).status_code == 403
    ok(client.post(f"{url}/verify", headers=auth(admin)))
    # Verified claims are revoked, never quietly rejected: revoking takes listings down.
    assert client.post(f"{url}/reject", headers=auth(admin), json={"reason": "pomyłka"}).status_code == 409
    with TestingSession() as db:
        actions = [a.action for a in db.query(AuditLog).all()]
    assert "property_authority.rejected" in actions and "admin.ownership_claims_viewed" in actions


@pytest.mark.parametrize("path", ["/v1/admin/property-authorities", "/v1/admin/media"])
def test_queues_are_for_administrators(client, owner, path):
    assert client.get(path).status_code == 401
    assert client.get(path, headers=auth(owner)).status_code == 403


def test_the_schedule_is_read_and_a_window_removed_by_the_provider_only(client, owner, admin):
    _, offer = draft(client, owner)
    url = f"/v1/classifieds/{offer}"
    assert client.get(f"{url}/viewing-schedule", headers=auth(owner)).status_code == 404  # unverified
    claim = ok(client.get("/v1/admin/property-authorities", headers=auth(admin)))["items"][0]["id"]
    ok(client.post(f"/v1/admin/property-authorities/{claim}/verify", headers=auth(admin)))
    assert ok(client.get(f"{url}/viewing-schedule", headers=auth(owner))) == {"settings": None, "windows": []}
    ok(client.put(f"{url}/viewing-settings", headers=auth(owner), json={}))
    window = ok(client.post(f"{url}/viewing-windows", headers=auth(owner), json={
        "window_type": "WEEKLY", "weekday": 2, "local_start_time": "17:00", "local_end_time": "19:00"}))
    schedule = ok(client.get(f"{url}/viewing-schedule", headers=auth(owner)))
    assert schedule["settings"]["timezone"] == "Europe/Warsaw" and schedule["windows"] == [window]
    other = register_and_login(client, "obcy@example.com", "host")
    assert client.delete(f"{url}/viewing-windows/{window['id']}", headers=auth(other)).status_code == 404
    ok(client.delete(f"{url}/viewing-windows/{window['id']}", headers=auth(owner)))
    assert ok(client.get(f"{url}/viewing-schedule", headers=auth(owner)))["windows"] == []


def test_a_claim_without_a_legal_name_says_so(client, owner, admin):
    draft(client, owner, name=None)
    claim = ok(client.get("/v1/admin/property-authorities", headers=auth(admin)))["items"][0]
    assert claim["holder_name"] is None
    assert client.post(f"/v1/admin/property-authorities/{claim['id']}/verify",
                       headers=auth(admin)).status_code == 409


