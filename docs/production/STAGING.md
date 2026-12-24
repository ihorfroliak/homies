# Test server (STAGE-001)

One Linux server that runs all of Homies behind one shared password. Not public, not production.
Rehearsed on a workstation and on every CI run; **no server exists yet**.

## What it needs

- Ubuntu 24.04, 2 CPU, 4 GB memory, 40 GB disk, Docker with Compose, git, openssl, curl.
- Ports 80 and 443 open, 22 for administration only. Nothing else.
- Three DNS names pointing at it: `test.<domain>`, `admin.test.<domain>`, `mail.test.<domain>`.

## First start

```bash
git clone https://github.com/ihorfroliak/homies.git && cd homies/ops/staging
./prepare.sh test.<domain> <your e-mail>   # makes .env with fresh secrets
./deploy.sh                                # builds, migrates, starts, checks
./demo-data.sh                             # optional: 12 invented listings
docker compose -f compose.yml exec api python -m app.scripts.create_admin you@<domain>
```

Copy `BACKUP_KEY` from `.env` to a password manager. The shared password is `GATE_PASSWORD`.

## New version

`git pull && ./deploy.sh`. It refuses uncommitted changes, copies the database and photos before the
migration, and ends with `smoke.sh`. The two latest migrations cannot be rolled back: repair forward,
or restore the copy.

## Mail and SMS

Every e-mail, sign-in codes included, lands in the test mailbox at `mail.test.<domain>` and goes nowhere
else. Phone sign-in says it is unavailable until `SMS_PROVIDER=smsapi` has a token. For a real mail
provider change `SMTP_*` and empty `MAIL_CA`.

## Copies

Nightly at 02:30 UTC and before every migration: database and photos, AES-256, readable check, 14 days,
in `ops/staging/backups`. `./restore.sh <file>` rehearses without touching anything; `--replace` restores.
**They live on the same server.** Losing the server loses them: download them, or add an off-site target.

## What is closed, checked by smoke.sh

The backend, its metrics, its documentation and admin routes are not reachable through any address.
Search engines are refused. Only Caddy publishes ports. Containers run without extra privileges.

## Not covered

No off-site copies, no alerts to a person, no log collection, one instance of everything, a short
interruption at each deployment. The street map comes from a free public source without a guarantee.
Enough for a test, not for production ([readiness](PRODUCTION-READINESS.md)).
