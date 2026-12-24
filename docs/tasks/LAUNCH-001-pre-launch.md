# LAUNCH-001 — what stood between the product and its first real users

| Field | Value |
|---|---|
| Status | CANDIDATE after CI |
| Owner (writer) | Claude Code |
| Baseline | ADM-001 `16ec5645dc0b037522f8823359dd6fe68586eedc` |
| Branch | `claude/LAUNCH-001-pre-launch` (contains PR #25, PR #26, DEP-002, FE-VIS-002, AUTH-001, OWN-001, ADM-001) |
| Audit | on request (D-115); own adversarial tests below |

## Contract

- `POST /v1/auth/login/admin` {email, password, code}: an access token, never a refresh token.
- `python -m app.scripts.create_admin EMAIL [--new-key]`: creates an administrator or replaces the
  authenticator key. The key is shown once; the password is typed, never an argument.
- `SMS_PROVIDER=smsapi`: real SMS through SMSAPI.pl. E-mail: the existing SMTP adapter.
- Web: `/regulamin` and `/prywatnosc`, drafts that say they are not in force.
- Migration `7e2c4a9d1f60`, EXPAND / rollback BLOCKED: `admin_second_factors`.

## Rules, each tested

1. Outside development an administrator without an authenticator cannot enter; in development it applies
   once enrolled. Enrolling is possible on the server only.
2. Checked where every request passes, so an old token, the public sign-in and a refresh do not help.
3. A code works once, also under a race (PostgreSQL). Every refusal is the same 401 and costs an attempt.
4. The database holds no key. Changing `JWT_SECRET` ends every authenticator: run `--new-key` again.
5. A repeated SMS request is recognised by the provider; errors never carry a number, a text or a token.
6. A deployment that names a provider without its credentials refuses to start.

## Not done

- No request ever reached SMSAPI.pl or Scaleway: accounts and keys do not exist. First send is a manual test.
- The legal texts were written from the code, not by a lawyer. Company details and retention are blank.
- No recorded acceptance of terms at sign-up (roadmap 1A item 1); it needs approved texts first.
- No recovery codes: a lost phone means `--new-key` on the server.
- No staging, no production street-map source, no test on a physical iPhone or with a real screen reader.
