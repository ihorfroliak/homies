#!/usr/bin/env bash
# Build this commit, back up, migrate, start, check. Run again for every new version.
set -euo pipefail
cd "$(dirname "$0")"
[ -f .env ] || { echo "Run ./prepare.sh first" >&2; exit 1; }
if [ -n "$(git status --porcelain -- ../../backend ../../frontend .)" ]; then
  echo "Uncommitted changes: the images carry a commit id, so commit first." >&2; exit 1
fi
export GIT_SHA; GIT_SHA="$(git rev-parse HEAD)"
. ./.env
dc() { docker compose -f compose.yml "$@"; }
# A stuck one-off job must stop the deployment, not hold it for ever.
bounded() { timeout "$1" docker compose -f compose.yml "${@:2}" </dev/null; }
step() { printf '\n== %s\n' "$*"; }

step "Build $GIT_SHA"
docker build -q --build-arg GIT_SHA="$GIT_SHA" -t "homies-api:$GIT_SHA" ../../backend & jobs="$!"
for app in web admin; do
  docker build -q --build-arg APP=$app --build-arg GIT_SHA="$GIT_SHA" \
    --build-arg NEXT_PUBLIC_MAP_STYLE_URL="${MAP_STYLE_URL:-}" -t "homies-$app:$GIT_SHA" ../../frontend & jobs="$jobs $!"
done
for job in $jobs; do wait "$job"; done

step "Database and its roles"
dc up -d --wait db
sql() { dc exec -T db psql -qX -v ON_ERROR_STOP=1 -U postgres -d "$DB_NAME" "$@"; }
SQL=../../backend/app/core/sql
sql -1 < $SQL/migration_role.sql >/dev/null
sql -1 < $SQL/app_role.sql >/dev/null
# Through standard input: passwords in arguments would show in the process list.
sql <<SQLEND
ALTER ROLE homies_migrator LOGIN PASSWORD '$MIGRATOR_DB_PASSWORD';
ALTER ROLE homies_app LOGIN PASSWORD '$APP_DB_PASSWORD';
SQLEND

if [ -n "$(sql -Atc "SELECT to_regclass('public.alembic_version')")" ]; then
  step "Backup before the migration"
  bounded 900 run --rm -T --no-deps backup once
fi
step "Migrate"
bounded 900 run --rm -T migrate
step "Start"
dc up -d --wait --remove-orphans
step "Check"
./smoke.sh
