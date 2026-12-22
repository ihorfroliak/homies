# AUTH-001 — sign in and sign up with a code, by e-mail or phone

| Field | Value |
|---|---|
| Status | IN_AUDIT after CI |
| Owner (writer) | Claude Code |
| Baseline | FE-VIS-002 `4ecf9bb50a2d5b95881d760641a3faf53c48e531` |
| Branch | `claude/AUTH-001-code-sign-in` |
| Codex audit required | **yes, mandatory** (05 §9: authentication, private identity data) |

## Goal

Founder, 2026-12-22: add registration by e-mail and mobile phone so clients get in quickly. One flow
for new and returning people: address or number, six-digit code, in. Passwords keep working.

## Contract

- `POST /v1/auth/code/start` `{email}` or `{phone}`: sends a code. Same answer with or without an account.
- `POST /v1/auth/code/confirm` adds `code` and optional `full_name`: a token pair and `created`. One 400
  for every bad code.
- Migration `5b1d9e7c3a42`, EXPAND / rollback BLOCKED: `sign_in_codes`; `users.email` nullable with
  `ck_users_reachable`.
- BFF `/bff/auth/code/{start,confirm}`; tokens only in httpOnly cookies.

## Security rules, each tested

1. Code: 6 digits, 10 minutes, 5 attempts, single use, one live per destination, HMAC at rest, row
   locked while judged (PostgreSQL race tests).
2. Sending: per IP and per destination limits; SMS only to `SIGN_IN_PHONE_PREFIXES` (`+48,+380`).
3. Pre-hijacking: the first proof of an e-mail registered but never proven resets the password, revokes
   refresh tokens and removes the phone. An access token already issued lives up to 30 minutes.
4. Administrators cannot sign in this way and get no hint.
5. Outside development a stub channel answers 503 instead of promising a code.

## Not done, needs decisions

- **No real SMS exists**; e-mail has an SMTP adapter without credentials. Provider, cost and DPA are the founder's.
- Terms and privacy pages do not exist, so sign-up shows no consent text. Required before real users.
- A phone-only account cannot add an e-mail yet. Recycled phone numbers open the previous owner's account.
- Number list +48/+380 is a proposal. Session lifecycle gaps stay in SEC-SESSION-001.
