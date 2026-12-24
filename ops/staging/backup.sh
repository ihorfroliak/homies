#!/usr/bin/env bash
# Runs in the backup container. "once": one copy and exit. Otherwise nightly at 02:30 UTC.
set -euo pipefail
umask 077
seal() { openssl enc -aes-256-cbc -pbkdf2 -salt -pass env:BACKUP_KEY -out "$1.part"; sync; mv "$1.part" "$1"; }
# One copy at a time: the nightly one and the one before a migration share a folder.
copy() (
  set -e
  exec 9> /backups/.lock; flock -w 600 9
  rm -f /backups/*.part
  base="/backups/homies_$(date -u +%Y%m%dT%H%M%SZ)"
  pg_dump -Fc | seal "$base.dump.enc"
  tar -C /media -cf - . | seal "$base.media.tar.enc"
  # A copy nobody can read is not a copy: read both to the end before deleting old ones.
  # (No grep -q: it stops reading early, which looks like a failure to the others.)
  openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_KEY -in "$base.dump.enc" \
    | { pg_restore -f -; cat > /dev/null; } | grep -c '^COPY public.users ' > /dev/null
  openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_KEY -in "$base.media.tar.enc" | tar -tf - >/dev/null
  find /backups -name 'homies_*.enc' -mtime "+${KEEP_DAYS:-14}" -delete
  echo "backup ok $base"
)
if [ "${1:-}" = once ]; then copy; exit; fi
while true; do
  bash "$0" once || echo "BACKUP FAILED $(date -u)" >&2  # not "copy ||": that would switch set -e off inside
  now=$(date -u +%s); next=$(date -u -d "02:30" +%s); [ "$next" -gt "$now" ] || next=$((next + 86400))
  sleep $((next - now)) & wait $!
done
