#!/usr/bin/env bash
# Make .env with fresh secrets and the test mailbox's certificate. Never overwrites .env.
# Usage: ./prepare.sh test.example.pl you@example.pl
set -euo pipefail
cd "$(dirname "$0")"
DOMAIN="${1:?domain, e.g. test.homies.pl}"; TLS="${2:?e-mail for certificate notices, or internal}"
PORT="${HTTPS_PORT:-443}"
[ -e .env ] && { echo ".env exists: secrets are kept. Delete it yourself to start over." >&2; exit 1; }
umask 077
secret() { openssl rand -hex "${1:-32}"; }
GATE="$(secret 8)"
HASH="$(docker run --rm caddy:2.10-alpine caddy hash-password --plaintext "$GATE")"
ORIGIN="https://$DOMAIN"; [ "$PORT" = 443 ] || ORIGIN="$ORIGIN:$PORT"
mkdir -p certs backups
if [ ! -e certs/ca.pem ]; then
  T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
  printf 'subjectAltName=DNS:mail\n' > "$T/ext"
  printf '[req]\nprompt=no\ndistinguished_name=n\nx509_extensions=c\n[n]\nCN=homies test mailbox CA\n[c]\nbasicConstraints=critical,CA:TRUE\nkeyUsage=critical,keyCertSign\nsubjectKeyIdentifier=hash\n' > "$T/ca.cnf"
  printf '[req]\nprompt=no\ndistinguished_name=n\n[n]\nCN=mail\n' > "$T/mail.cnf"
  openssl req -x509 -newkey rsa:2048 -nodes -days 1825 -config "$T/ca.cnf" -keyout "$T/ca.key" -out certs/ca.pem 2>/dev/null
  openssl req -newkey rsa:2048 -nodes -config "$T/mail.cnf" -keyout certs/mail.key -out "$T/mail.csr" 2>/dev/null
  openssl x509 -req -in "$T/mail.csr" -CA certs/ca.pem -CAkey "$T/ca.key" -CAcreateserial -CAserial "$T/s" -days 1825 -extfile "$T/ext" -out certs/mail.pem 2>/dev/null
  chmod 755 certs; chmod 644 certs/*   # readable by the unprivileged containers; the key opens a test mailbox only
fi
cat > .env <<ENV
SITE_HOST='$DOMAIN'
ADMIN_HOST='admin.$DOMAIN'
MAIL_HOST='mail.$DOMAIN'
PUBLIC_ORIGIN='$ORIGIN'
TLS='$TLS'
HTTP_PORT='${HTTP_PORT:-80}'
HTTPS_PORT='$PORT'
SUBNET='${SUBNET:-10.213.77.0/24}'
GATE_USER='homies'
GATE_PASSWORD='$GATE'
GATE_HASH='$HASH'
DB_NAME='homies_staging_test'
DB_PASSWORD='$(secret 24)'
MIGRATOR_DB_PASSWORD='$(secret 24)'
APP_DB_PASSWORD='$(secret 24)'
JWT_SECRET='$(secret 32)'
WEBHOOK_SECRET='$(secret 32)'
BACKUP_KEY='$(secret 32)'
SMTP_HOST='mail'
SMTP_PORT='1025'
SMTP_USER='homies'
SMTP_PASSWORD='$(secret 16)'
SMTP_FROM='noreply@$DOMAIN'
MAIL_CA='/certs/ca.pem'
SMS_PROVIDER='stub'
SMSAPI_TOKEN=''
SMSAPI_SENDER=''
MAP_STYLE_URL='https://tiles.openfreemap.org/styles/positron'
ENV
echo "Ready. Addresses: $ORIGIN, admin.$DOMAIN, mail.$DOMAIN"
echo "Shared password: GATE_USER and GATE_PASSWORD in ops/staging/.env"
echo "Copy BACKUP_KEY to a password manager: without it the backups cannot be opened."
