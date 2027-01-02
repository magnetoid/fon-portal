#!/usr/bin/env bash
# Runs on the server, in /opt/fon-janus. Commands:
#   model      choose the AI service and the model, and enter its key. The key shows nowhere, and it stays on this server
#   up         build and start Janus, also after a change here
#   portal-env write the settings of the portal to /opt/fon-janus-portal.env
#   status     whether it runs, and its last messages
set -euo pipefail
cd "$(dirname "$0")"
umask 077
own=/opt/fon-janus.env          # for Janus: its key, the public half of the pass key, and the AI model
signing=/opt/fon-janus-sign.env # for the portal: the private half. Janus never gets it
if [ ! -f "$signing" ]; then
  pem=$(openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt)
  printf 'JANUS_PRIVATE_KEY=%s\n' "$(printf '%s\n' "$pem" | base64 -w0)" > "$signing"
fi
if [ ! -f "$own" ]; then
  . "$signing"
  printf 'API_SERVER_KEY=%s\nPORTAL_PUBLIC_KEY=%s\n' "$(openssl rand -hex 32)" "$(printf %s "$JANUS_PRIVATE_KEY" | base64 -d | openssl pkey -pubout | base64 -w0)" > "$own"
fi
put() { { grep -v "^$1=" "$own" || true; printf '%s=%s\n' "$1" "$2"; } > "$own.new" && mv "$own.new" "$own"; }
value() { sed -n "s/^$1=//p" "$own"; }
export PORTAL_URL="${PORTAL_URL:-https://fon.imbamarketing.com}" PORTAL_NETWORK="${PORTAL_NETWORK:-$(sed -n 's/^PORTAL_NETWORK=//p' /opt/fon-supabase.env)}"

case "${1:-}" in
model)
  echo "Which AI service?  1 Anthropic (Claude)   2 OpenAI   3 OpenRouter"
  read -rp "Number: " n
  case "$n" in
    1) provider=anthropic; name=ANTHROPIC_API_KEY; model=claude-sonnet-5-6;;
    2) provider=openai; name=OPENAI_API_KEY; model=;;
    3) provider=openrouter; name=OPENROUTER_API_KEY; model=;;
    *) echo "Choose 1, 2 or 3." >&2; exit 1;;
  esac
  read -rp "Name of the model${model:+ (Enter for $model)}: " typed; model="${typed:-$model}"
  [[ "$model" =~ ^[A-Za-z0-9._:/-]{2,100}$ ]] || { echo "That is not the name of a model." >&2; exit 1; }
  read -rsp "Key (it stays hidden while you paste it): " key; echo
  [[ "$key" =~ ^[A-Za-z0-9._-]{20,300}$ ]] || { echo "That does not look like a key." >&2; exit 1; }
  put JANUS_PROVIDER "$provider"; put JANUS_MODEL "$model"; put "$name" "$key"
  echo "Saved.";;
up)
  [ -n "$(value JANUS_MODEL)" ] || { echo "Choose the AI model first: $0 model" >&2; exit 1; }
  docker compose up -d --build --wait < /dev/null;;
portal-env)
  . "$signing"
  printf 'JANUS_URL=http://fon-janus:8642\nJANUS_API_KEY=%s\nJANUS_PRIVATE_KEY=%s\nJANUS_MODEL=%s\n' "$(value API_SERVER_KEY)" "$JANUS_PRIVATE_KEY" "$(value JANUS_MODEL)" > /opt/fon-janus-portal.env
  echo "Written to /opt/fon-janus-portal.env";;
status)
  docker compose ps --format '{{.Service}} {{.Status}}'; docker compose logs --tail 15 janus;;
*) sed -n '2,7p' "$0"; exit 1;;
esac
