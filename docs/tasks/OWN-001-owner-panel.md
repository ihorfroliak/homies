# OWN-001 — owner panel: add a flat, publish it, manage it

| Field | Value |
|---|---|
| Status | IN_AUDIT after CI |
| Owner (writer) | Claude Code |
| Baseline | AUTH-001 `8271357d30379b626a9ec2f22f772dac474ec837` |
| Branch | `claude/OWN-001-owner-panel` |
| Codex audit required | **yes, mandatory** (05 §9: authorisation, PropertyAuthority, private identity data, exact address, media) |

## Goal

Founder, 2026-12-24: the owner's panel, then the admin screens. An owner adds a flat from a phone in a
few minutes, always sees what happens next and who does it, and publishes with one button.

## Contract

- `POST /v1/me/host`: guest to host, 409 for an administrator. Grants no right over any property.
- `PUT /v1/classifieds/{id}/content` (`expected_version`): title and description, 409 on a stale version.
- `GET /v1/properties/{id}/media/{asset}/content`: the uploader sees a photo before approval, `no-store`.
- `GET /v1/classifieds/{id}/viewing-schedule`, `DELETE /v1/classifieds/{id}/viewing-windows/{window}`.
- Read models for ADM-001: `GET /v1/admin/property-authorities`, `POST …/{id}/reject`, `GET /v1/admin/media`.
- No migration.
- Web: `/panel/oferty`, `/panel/oferty/nowa`, `/panel/oferty/{id}`. The BFF opens only the listed owner
  routes, no admin route; only the photo upload may carry 10 MB and take 60 s.

## Rules, each tested

1. Publishing is offered only after Homies verified the claim; the backend refuses it anyway (403).
2. Publishing attaches approved photos only; the first becomes the cover if there is none.
3. Repeating a failed save sends the same flat once. A flat corrected after the failure is a new flat.
4. Amounts are read exactly ("3 200,50" is 320050 groszy) or refused, never guessed.
5. The exact address and the legal name do not appear on the public listing.
6. A held listing offers a review request, not publishing.
7. The ownership queue shows private data to administrators only, and each read is audited.

## Not done

- No upload of ownership documents: the team contacts the owner. Storing deeds needs a retention decision.
- A flat's facts (address, area, rooms) cannot be corrected after saving.
- If the draft fails and the person leaves the page, the flat stays without a listing and is not shown.
- The map pin is optional and needs a street map source; the current one is for development only.
- Edited text of a published listing is visible at once; it is moderated after a report, not before.

## Found on the way

A page could wait forever for a silent backend: the deadline timer fired, but the patched `fetch` did not
always hear the abort. Present before this task (same failure on AUTH-001). `src/server/deadline.ts` now
ends the wait itself: 12 of 48 requests hung before, 0 of 432 after, against a backend that never answers.
