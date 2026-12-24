"""What the owner's panel needs beyond the listing lifecycle (OWN-001).

Every endpoint asks the same authority question as its neighbours in
properties/router.py; nothing here publishes or verifies anything.
"""

from typing import Annotated, cast

from fastapi import APIRouter, Depends, HTTPException, Response, status
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import CursorResult, update
from sqlalchemy.orm import Session

from app.core.audit import audit
from app.core.db import get_db
from app.core.security import get_current_user, require_role
from app.modules.identity.models import User
from app.modules.identity.schemas import UserOut
from app.modules.media import storage
from app.modules.media.models import MediaAsset
from app.modules.properties import authority
from app.modules.properties.models import ClassifiedOffer
from app.modules.properties.router import _authorized_offer, _public
from app.modules.properties.schemas import ClassifiedOut

router = APIRouter(tags=["properties"])


@router.post("/me/host", response_model=UserOut)
def become_host(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    """Let this account prepare listings. It grants no right over any property:
    each claim is still checked by Homies before anything can be published."""
    if user.role == "admin":
        raise HTTPException(status.HTTP_409_CONFLICT, "An administrator account cannot list")
    if user.role == "guest":
        user.role = "host"
        audit(db, actor=user.id, action="user.became_host", entity_type="user", entity_id=user.id)
        db.commit()
    return user


class ContentUpdate(BaseModel):
    """`expected_version` as for a price change: an edit made against an older
    version loses with 409 instead of overwriting."""

    model_config = ConfigDict(extra="forbid")

    expected_version: int
    title: Annotated[str, StringConstraints(strip_whitespace=True, min_length=3, max_length=140)]
    description: Annotated[str, StringConstraints(strip_whitespace=True, max_length=4000)]


@router.put("/classifieds/{offer_id}/content", response_model=ClassifiedOut,
            responses={404: {"description": "Offer not found, or not the caller's."},
                       409: {"description": "Changed by someone else, or archived."}})
def change_content(offer_id: str, body: ContentUpdate, user=Depends(require_role("host")),
                   db: Session = Depends(get_db)):
    """Title and description, in any status but archived. Not a confirmation."""
    offer = _authorized_offer(db, user, offer_id, verified=False)
    changed = cast(CursorResult, db.execute(
        update(ClassifiedOffer)
        .where(ClassifiedOffer.id == offer.id,
               ClassifiedOffer.version == body.expected_version,
               ClassifiedOffer.status != "archived")
        .values(title=body.title, description=body.description,
                version=ClassifiedOffer.version + 1)
        .execution_options(synchronize_session=False)
    ))
    if changed.rowcount != 1:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "The listing was changed by someone else, or is archived. Reload and try again.")
    audit(db, actor=user.id, action="classified.content_changed",
          entity_type="classified_offer", entity_id=offer.id)
    db.commit()
    db.refresh(offer)
    return _public(offer)


@router.get("/properties/{property_id}/media/{asset_id}/content",
            responses={200: {"content": {"image/*": {}}, "description": "The photo"},
                       404: {"description": "No such photo on a property the caller manages"}})
def own_photo(property_id: str, asset_id: str, user: User = Depends(get_current_user),
              db: Session = Depends(get_db)):
    """A photo as its uploader sees it before Homies approves it; the public
    address serves approved photos only. Sanitised bytes, never cached."""
    authority.require(db, user, property_id, "MANAGE_MEDIA")
    asset = db.get(MediaAsset, asset_id)
    if (asset is None or asset.property_id != property_id or asset.archived_at is not None
            or not asset.file.servable):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Media not found")
    return Response(content=storage.storage().get(asset.file.storage_key),
                    media_type=asset.file.mime_type or "application/octet-stream",
                    headers={"Cache-Control": "private, no-store",
                             "X-Content-Type-Options": "nosniff"})
