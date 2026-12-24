# STAGE-001 — a test server that one command starts

| Field | Value |
|---|---|
| Status | CANDIDATE after CI |
| Owner (writer) | Claude Code |
| Baseline | LAUNCH-001 `fa59e658e657a9a6a83f40e130c08954685cc769` |
| Branch | `claude/STAGE-001-staging-bundle` |
| Audit | on request (D-115) |

Scope: `ops/staging/`, `frontend/Dockerfile`, CI job `staging`, [guide](../production/STAGING.md).
No server was bought, no provider switched on, nothing deployed (canon rule 8).

Rehearsed 2026-12-24 on a workstation: first start, a second deployment over the first, sign-in code by
e-mail, owner path, photo, team sign-in with and without a code, publication, per-person rate limits
behind the proxy, restore drill, and a full restore after deliberate damage.

Also changed: the SMTP adapter now checks the mail server's certificate. It did not before, so a password
could have been given to an impostor.

Not checked: real certificates from Let's Encrypt, a real server's firewall, load.
