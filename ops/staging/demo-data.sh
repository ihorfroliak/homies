#!/usr/bin/env bash
# Optional: fill an EMPTY test environment with invented listings. Their published test
# passwords are switched off at once, so nobody can sign in as these people.
set -euo pipefail
cd "$(dirname "$0")"; . ./.env; export GIT_SHA="${GIT_SHA:-$(git rev-parse HEAD)}"
dc() { docker compose -f compose.yml "$@"; }
sql() { dc exec -T db psql -qXAt -v ON_ERROR_STOP=1 -U postgres -d "$DB_NAME" "$@"; }
[ "$(sql -c 'SELECT count(*) FROM classified_offers')" = 0 ] || { echo "Not empty: nothing added." >&2; exit 1; }
off() { sql -c "UPDATE users SET password_hash = '!' WHERE email LIKE 'e2e-%@example.com'"; }
trap off EXIT
dc run --rm --no-deps -e ENV=ci -e HOMIES_ALLOW_E2E_SEED=1 -e EMAIL_PROVIDER=stub -e SSL_CERT_FILE= -e RATE_LIMIT_ENABLED=false api \
  sh -c "pip install -q --root-user-action=ignore -c constraints.txt httpx && python -m app.scripts.seed_e2e"
# The site remembers for a while which cities exist.
dc restart web
