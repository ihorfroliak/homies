"""What waits for a person at Homies: ownership claims and new photos (ADM-001).

Read models only, plus refusing a claim. They show private data (legal name,
exact address, contact), because checking a claim needs it, so every read of
the ownership queue is audited with ids.
"""

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.audit import audit
from app.core.db import get_db
from app.core.security import require_role
from app.modules.identity.models import LegalParty, PersonLegalParty, User
from app.modules.media.models import MediaAsset
from app.modules.properties.models import ClassifiedOffer, Property, PropertyAuthority
from app.modules.trust import moderation

router = APIRouter(prefix="/admin", tags=["admin"], dependencies=[Depends(require_role("admin"))])


class WorkOut(BaseModel):
    """How much waits, as numbers only: no private data, so nothing to audit."""

    ownership_claims: int
    photos: int
    moderation_targets: int


@router.get("/work", response_model=WorkOut)
def work_waiting(db: Session = Depends(get_db)):
    return WorkOut(
        ownership_claims=db.scalar(select(func.count()).select_from(PropertyAuthority).where(
            PropertyAuthority.status == "ACTIVE",
            PropertyAuthority.verification_state == "UNVERIFIED")) or 0,
        photos=db.scalar(select(func.count()).select_from(MediaAsset).where(
            MediaAsset.moderation_state == "PENDING", MediaAsset.archived_at.is_(None))) or 0,
        moderation_targets=moderation.queue(db, limit=1, offset=0)[1],
    )


class ListingRef(BaseModel):
    id: str
    title: str
    status: str


class ClaimOut(BaseModel):
    id: str
    property_id: str
    authority_type: str
    verification_state: str
    created_at: datetime
    holder_name: str | None   # the legal name to compare with the register
    holder_display_name: str
    account_email: str | None
    account_phone: str | None
    address: str
    unit_number: str | None
    listings: list[ListingRef]


class ClaimPage(BaseModel):
    items: list[ClaimOut]
    total: int


def _listings(db: Session, property_ids: set[str]) -> dict[str, list[ListingRef]]:
    out: dict[str, list[ListingRef]] = {}
    for o in db.scalars(select(ClassifiedOffer).where(ClassifiedOffer.property_id.in_(property_ids))
                        .order_by(ClassifiedOffer.created_at)):
        out.setdefault(o.property_id, []).append(ListingRef(id=o.id, title=o.title, status=o.status))
    return out


@router.get("/property-authorities", response_model=ClaimPage)
def ownership_claims(
    state: Literal["UNVERIFIED", "VERIFIED", "REJECTED"] = "UNVERIFIED",
    limit: int = Query(default=50, ge=1, le=100), offset: int = Query(default=0, ge=0, le=10_000),
    admin: User = Depends(require_role("admin")), db: Session = Depends(get_db),
):
    """Claims in force by verification state, oldest first."""
    where = (PropertyAuthority.status == "ACTIVE", PropertyAuthority.verification_state == state)
    total = db.scalar(select(func.count()).select_from(PropertyAuthority).where(*where)) or 0
    rows = db.execute(
        select(PropertyAuthority, Property, LegalParty, PersonLegalParty, User)
        .join(Property, Property.id == PropertyAuthority.property_id)
        .join(LegalParty, LegalParty.id == PropertyAuthority.holder_legal_party_id)
        .outerjoin(PersonLegalParty, PersonLegalParty.legal_party_id == LegalParty.id)
        .outerjoin(User, User.id == PropertyAuthority.created_by_user_id)
        .where(*where).order_by(PropertyAuthority.created_at, PropertyAuthority.id)
        .limit(limit).offset(offset)
    ).all()
    listings = _listings(db, {prop.id for _, prop, *_ in rows})
    items = []
    for claim, prop, party, person, account in rows:
        a = prop.address_record
        street = " ".join(p for p in (a.thoroughfare, a.building_number) if p) or a.unstructured_text
        legal = " ".join(p for p in (person.legal_first_name, person.legal_last_name) if p) if person else ""
        items.append(ClaimOut(
            id=claim.id, property_id=prop.id, authority_type=claim.authority_type,
            verification_state=claim.verification_state, created_at=claim.created_at,
            holder_name=legal or None, holder_display_name=party.display_name,
            account_email=account.email if account else None,
            account_phone=account.phone if account else None,
            address=", ".join(p for p in (street, f"{a.postal_code} {prop.display_city}".strip()) if p),
            unit_number=prop.unit_number, listings=listings.get(prop.id, []),
        ))
    audit(db, actor=admin.id, action="admin.ownership_claims_viewed", entity_type="property_authority",
          entity_id=state, data={"ids": [i.id for i in items]})
    db.commit()
    return ClaimPage(items=items, total=total)


class RejectIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    # For the audit trail; the owner is told only that the check failed.
    reason: str = Field(min_length=3, max_length=500)


@router.post("/property-authorities/{authority_id}/reject", status_code=204,
             responses={409: {"description": "Verified or no longer in force: revoke instead"}})
def reject_claim(authority_id: str, body: RejectIn, admin: User = Depends(require_role("admin")),
                 db: Session = Depends(get_db)):
    """The check did not confirm the claim. The owner keeps the draft and can be
    verified later; a claim already verified is revoked, which takes listings down."""
    claim = db.scalar(select(PropertyAuthority).where(PropertyAuthority.id == authority_id)
                      .with_for_update())
    if claim is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Authority not found")
    if claim.status != "ACTIVE" or claim.verification_state == "VERIFIED":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only an unverified claim in force can be rejected")
    claim.verification_state = "REJECTED"
    claim.version += 1
    audit(db, actor=admin.id, action="property_authority.rejected", entity_type="property_authority",
          entity_id=claim.id, data={"reason": body.reason})
    db.commit()


class PendingPhoto(BaseModel):
    id: str
    property_id: str
    created_at: datetime
    width_px: int | None
    height_px: int | None
    listings: list[ListingRef]


class PhotoPage(BaseModel):
    items: list[PendingPhoto]
    total: int


@router.get("/media", response_model=PhotoPage)
def pending_photos(limit: int = Query(default=50, ge=1, le=100),
                   offset: int = Query(default=0, ge=0, le=10_000), db: Session = Depends(get_db)):
    """New photos waiting for approval, oldest first. The picture itself is
    /admin/moderation/media/{id}/content, where every view is audited."""
    where = (MediaAsset.moderation_state == "PENDING", MediaAsset.archived_at.is_(None))
    total = db.scalar(select(func.count()).select_from(MediaAsset).where(*where)) or 0
    rows = list(db.scalars(select(MediaAsset).where(*where)
                           .order_by(MediaAsset.created_at, MediaAsset.id).limit(limit).offset(offset)))
    listings = _listings(db, {m.property_id for m in rows})
    return PhotoPage(total=total, items=[PendingPhoto(
        id=m.id, property_id=m.property_id, created_at=m.created_at, width_px=m.width_px,
        height_px=m.height_px, listings=listings.get(m.property_id, [])) for m in rows])


