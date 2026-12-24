#!/usr/bin/env bash
# Does the running environment answer, and is everything that must be closed closed?
set -uo pipefail
cd "$(dirname "$0")"; . ./.env
FAILED=0; K=(); [ "$TLS" = internal ] && K=(-k)
get() { curl -s "${K[@]}" -m 15 --resolve "$1:$HTTPS_PORT:${EDGE_IP:-127.0.0.1}" "${@:3}" "https://$1:$HTTPS_PORT$2"; }
gate() { printf 'user = "%s:%s"\n' "$GATE_USER" "$GATE_PASSWORD" | get "$1" "$2" -K - "${@:3}"; }
is() { if [ "$2" = "$3" ]; then echo "ok    $1"; else echo "FAIL  $1: expected $3, got $2"; FAILED=1; fi; }
code=(-o /dev/null -w '%{http_code}')
for h in "$SITE_HOST" "$ADMIN_HOST" "$MAIL_HOST"; do is "$h asks for the password" "$(get "$h" / "${code[@]}")" 401; done
is "site opens" "$(gate "$SITE_HOST" / "${code[@]}")" 200
is "results open (site reaches the database)" "$(gate "$SITE_HOST" /wynajem "${code[@]}")" 200
is "team sign-in opens" "$(gate "$ADMIN_HOST" /logowanie "${code[@]}")" 200
is "test mailbox opens" "$(gate "$MAIL_HOST" / "${code[@]}")" 200
for p in /v1/classifieds /metrics /docs /openapi.json /v1/admin/work /readyz; do is "backend not reachable: $p" "$(gate "$SITE_HOST" $p "${code[@]}")" 404; done
is "unknown photo" "$(gate "$SITE_HOST" /v1/media/00000000-0000-0000-0000-000000000000 "${code[@]}")" 404
H="$(gate "$SITE_HOST" / -D - -o /dev/null | tr -d '\r' | tr 'A-Z' 'a-z')"
for want in "strict-transport-security: max-age=31536000" "x-robots-tag: noindex" "content-security-policy: default-src 'self'"; do
  case "$H" in *"$want"*) is "header ${want%%:*}" yes yes;; *) is "header ${want%%:*}" no yes;; esac; done
is "sign-in code is sent by e-mail" "$(gate "$SITE_HOST" /bff/auth/code/start "${code[@]}" -X POST -H 'content-type: application/json' -H "origin: $PUBLIC_ORIGIN" -H 'x-homies-csrf: 1' -d '{"email":"smoke@example.com"}')" 200
[ $FAILED = 0 ] && echo "All checks passed." || echo "Some checks failed."
exit $FAILED
