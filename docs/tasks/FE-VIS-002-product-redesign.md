# FE-VIS-002 — product redesign of the seeker experience

| Field | Value |
|---|---|
| Status | IN_PROGRESS |
| Owner (writer) | Claude Code |
| Baseline | FE-UX-KRK-002R `0790988` merged with DEP-002 `a6ac381` |
| Branch | `claude/FE-VIS-002-product-redesign` |
| Codex audit required | yes, bounded: R1 presentation, one search parameter, synthetic seed |

## Goal and authorization

Founder, 2026-12-22: the design looks weak, it may start from zero; it must be beautiful, convenient
and intuitive; frontend is the highest priority. The cleaning-first part of that message belongs to
HeyHomie (confirmed the same day) and is not in this scope.

## In scope

- Light theme: clean paper, green-black ink, brand green for actions, one yellow accent reserved for
  the full monthly cost. Supersedes the warm 001C surface and the brown action colour.
- Home: promise and search first, rooms in the search, quick links to real filtered results, one real
  listing shown as a cost receipt, newest listings, area tiles, then the district explorer.
- Listing card: photo and full monthly cost lead, save is a heart (accessible name unchanged),
  compact form beside the map.
- Listing page: photo leads, price and move-in cost in the first screen, one-row action bar on phones.
- Sign-in, registration and guest gates as narrow cards with a visible chosen mode.
- `/szukaj` accepts `pokoje_od` (1-9) next to `koszt_do`.
- E2E seed: drawn interiors, three per listing, instead of colour fields. Synthetic data only.

## Hard invariants

Amounts come from the API and are never summed in the UI. "ok." and "od" keep marking estimates and
lower bounds. Approximate location only. No invented listings, counts, reviews or urgency. Sessions,
quotas, idempotency, viewing and message rules unchanged. No backend API, schema or migration change.

## Out of scope

Owner onboarding, moderator UI, legal pages, map provider for beta or production (G-11), deployment.
A street map is used in the local preview only.
