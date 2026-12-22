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

## Python pins

filelock 4.2.1 to 4.3.3 and dnspython 2.9.0 to 2.9.2, installed in the Python 3.12.15 image whose
packages matched all 70 pins; only these two changed and pip check is clean. pillow 13.0.0 has one
advisory (GHSA-rr9w-vmjp-9cg9, ImageMath) and no fixed release. The founder approved a temporary
CI exception on 2026-12-22. It names that one advisory, and a test fails if the application starts
using ImageMath. Remove it with the first fixed Pillow release.
