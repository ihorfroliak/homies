# DEP-002 — web dependency security refresh

| Field | Value |
|---|---|
| Status | IN_PROGRESS |
| Owner (writer) | Claude Code |
| Baseline SHA | d103a4cf5c966320efe2b13a2fae9b73f601d276 |
| Branch | claude/DEP-002-security-refresh |
| Codex audit required | yes: security dependency change (05 §9), risk R2 |

## Scope

npm audit on 2026-12-22 reported 14 packages (3 critical, 3 high, 8 moderate). next and
eslint-config-next go from 16.3.8 to 16.4.6, the lowest line that clears every listed next
advisory. Transitive fixes come from npm audit fix, limited to releases published before
2026-12-08. The unused /_next/image endpoint, subject of GHSA-2464-fhr4-w9xw, is turned off.
No application behaviour, API or schema change.

## Not in scope: Python pins

pip-audit also reports filelock 4.2.1, dnspython 2.9.0 and pillow 13.0.0 in
backend/constraints.txt. That file must be rebuilt in the Python 3.12 image, not edited by hand,
so it waits for Docker. pillow has no fixed release; the advisory is in ImageMath, which
backend/app does not use. An audit exception is a founder decision. Until both are done the
backend CI job is expected to fail its dependency audit, on main as well.
