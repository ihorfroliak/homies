#!/usr/bin/env bash
# Restore a copy. Without --replace it goes to a separate database and changes nothing: a drill.
# Usage: ./restore.sh backups/homies_<time>.dump.enc [--replace]
set -euo pipefail
cd "$(dirname "$0")"
DUMP="${1:?path to a .dump.enc file}"; . ./.env; export GIT_SHA="${GIT_SHA:-$(git rev-parse HEAD)}"
dc() { docker compose -f compose.yml "$@"; }
export MSYS_NO_PATHCONV=1  # only matters for a rehearsal in Git Bash on Windows
# The copies belong to root (0600), so the backup container opens them; it already has the key.
open() { dc run --rm -T --no-deps --entrypoint openssl backup enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_KEY -in "/backups/$(basename "$1")" </dev/null; }
sql() { dc exec -T db psql -qXAt -v ON_ERROR_STOP=1 -U postgres "$@"; }
if [ "${2:-}" = --replace ]; then
  read -r -p "Replace ALL data in $DB_NAME with $DUMP? Type the database name: " answer
  [ "$answer" = "$DB_NAME" ] || { echo "Nothing changed."; exit 1; }
  TARGET="$DB_NAME"; dc stop edge web admin api backup
else TARGET="${DB_NAME}_drill"; fi
sql -d postgres -c "DROP DATABASE IF EXISTS \"$TARGET\" WITH (FORCE)" -c "CREATE DATABASE \"$TARGET\""
open "$DUMP" | dc exec -T db pg_restore -U postgres -d "$TARGET" --exit-on-error
echo "restored into $TARGET: $(sql -d "$TARGET" -c "SELECT count(*) || ' users, ' || (SELECT count(*) FROM classified_offers) || ' listings, schema ' || (SELECT version_num FROM alembic_version) FROM users")"
if [ "$TARGET" = "$DB_NAME" ]; then
  open "${DUMP%.dump.enc}.media.tar.enc" | dc run --rm --no-deps -T --entrypoint tar -v homies-staging_media:/target backup -C /target -xf -
  dc up -d --wait; ./smoke.sh
else sql -d postgres -c "DROP DATABASE \"$TARGET\" WITH (FORCE)"; echo "drill copy removed"; fi
