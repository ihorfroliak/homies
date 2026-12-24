# ADM-001 — the team app: claims, photos, reports

| Field | Value |
|---|---|
| Status | IN_AUDIT after CI |
| Owner (writer) | Claude Code |
| Baseline | OWN-001 `9f29e7ed861169970eaac043a466590981a1cd40` |
| Branch | `claude/ADM-001-admin-app` |
| Codex audit required | **yes, mandatory** (05 §9: authentication, admin privilege, PropertyAuthority, private identity data, exact address) |

## Goal

Founder, 2026-12-24: the admin screens after the owner's panel. The team sees what waits, checks a claim
against the land register, approves photos, and decides on reports without touching the API by hand.

## Contract

- `frontend/admin`: separate Next.js app and origin (canon 03 §3), Polish, desktop first (DESIGN-001 §2).
  Shares design tokens, fonts, generated API types and dependency-free server helpers with `frontend/web`.
- Pages: work counters, ownership claims (waiting, verified, rejected), new photos, reports with listing,
  message and photo review, audit history, users (read only).
- `GET /v1/admin/work`: three counts, administrators only, no private data. No migration.

## Rules, each tested

1. Administrators only. An ordinary account gets the same answer as a wrong password and no cookie.
   The backend checks the role on every call; the cookie proves nothing by itself.
2. Only the 30-minute access token is kept, in a `__Host-` httpOnly, Secure, SameSite=Strict cookie.
   No refresh token is stored. Every answer is `no-store` and `noindex`.
3. Reading the queue is not a review: links never prefetch, only "Rozpocznij przegląd" opens a target.
4. A decision is sent against the state that was shown. If someone decided first, the draft stays, the
   new state is shown, and nothing is sent again without a person.
5. Nothing is preselected. Confirming or revoking a claim, and final removals, need an explicit tick.
6. Closing conversations is offered only for hiding a listing over a scam, a fake or a safety risk.
7. Photos pass through the app server; the browser never holds a token.

## Not done, needed before real use

- **No second factor and no network restriction.** An administrator is protected by a password and rate
  limits only. Before production: MFA or access behind a VPN/identity proxy, and personal accounts.
- One role, `admin`: no separate moderator role, no four-eyes rule.
- Signing out forgets the token in the browser; the backend has no endpoint to revoke it. The refresh
  token issued at sign-in is discarded, not revoked (SEC-SESSION-001).
- Reported users and properties have no screen; the API has no target view for them either.
- The team contacts owners outside the system; documents are not stored.
