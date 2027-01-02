#!/usr/bin/env bash
# Runs on the server, in /opt/fon-janus. Commands:
#   model      choose or change the AI service and its model, and enter its key. The key shows nowhere, and it stays on this server
#   up         build and start Janus, also after a change here
#   portal-env write the settings of the portal to /opt/fon-janus-portal.env
#   status     whether it runs, and its last messages
set -euo pipefail
cd "$(dirname "$0")"
umask 077
own=/opt/fon-janus.env          # for Janus: its key, the public half of the pass key, and the AI model
keys=/opt/fon-janus-keys.env     # the key of every AI service that was used before. They stay here
signing=/opt/fon-janus-sign.env # for the portal: the private half. Janus never gets it
if [ ! -f "$signing" ]; then
  pem=$(openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt)
  printf 'JANUS_PRIVATE_KEY=%s\n' "$(printf '%s\n' "$pem" | base64 -w0)" > "$signing"
fi
if [ ! -f "$own" ]; then
  . "$signing"
  printf 'API_SERVER_KEY=%s\nPORTAL_PUBLIC_KEY=%s\n' "$(openssl rand -hex 32)" "$(printf %s "$JANUS_PRIVATE_KEY" | base64 -d | openssl pkey -pubout | base64 -w0)" > "$own"
fi
value() { sed -n "s/^$1=//p" "$own"; }
export PORTAL_URL="${PORTAL_URL:-https://fon.imbamarketing.com}" PORTAL_NETWORK="${PORTAL_NETWORK:-$(sed -n 's/^PORTAL_NETWORK=//p' /opt/fon-supabase.env)}"

case "${1:-}" in
model)
  echo "Which AI service?"
  echo "  1 OpenRouter (one key for the models of nearly every company)"
  echo "  2 OpenAI   3 Google Gemini   4 DeepSeek   5 Qwen   6 xAI Grok   7 Kimi   8 Z.AI GLM   9 Anthropic Claude"
  read -rp "Number: " n
  case "$n" in
    1) provider=openrouter; name=OPENROUTER_API_KEY;;
    2) provider=openai-api; name=OPENAI_API_KEY;;
    3) provider=gemini; name=GEMINI_API_KEY;;
    4) provider=deepseek; name=DEEPSEEK_API_KEY;;
    5) provider=alibaba; name=DASHSCOPE_API_KEY;;
    6) provider=xai; name=XAI_API_KEY;;
    7) provider=kimi-coding; name=KIMI_API_KEY;;
    8) provider=zai; name=GLM_API_KEY;;
    9) provider=anthropic; name=ANTHROPIC_API_KEY;;
    *) echo "Choose a number from 1 to 9." >&2; exit 1;;
  esac
  touch "$keys"; old=$(sed -n "s/^$name=//p" "$keys")
  read -rsp "Key (it stays hidden while you paste it${old:+, Enter for the one from last time}): " key; echo; key="${key:-$old}"
  [[ "$key" =~ ^[A-Za-z0-9._-]{20,300}$ ]] || { echo "That does not look like a key." >&2; exit 1; }
  code=0; list=$(python3 models.py "$provider" <<< "$key") || code=$?
  [ $code != 2 ] || { echo "The service refuses this key. Nothing was changed." >&2; exit 1; }
  [ $code = 0 ] || echo "The service gave no list of its models, so the name is not checked. Write it exactly."
  while :; do
    read -rp "Name of the model${list:+, or a part of it to search}: " model
    [[ "$model" =~ ^[A-Za-z0-9._:/~-]{2,100}$ ]] || { echo "That is not the name of a model."; continue; }
    if [ -z "$list" ] || grep -qxF -- "$model" <<< "$list"; then break; fi
    found=$(grep -iF -- "$model" <<< "$list" || true)
    if [ -z "$found" ]; then echo "No model has this in its name."; continue; fi
    echo "Write one of these in full:"; head -n 40 <<< "$found" | sed 's/^/  /'
    [ "$(wc -l <<< "$found")" -le 40 ] || echo "  … and more. Search for a longer part."
  done
  # Janus gets only the key of the service that it uses, so nothing can go to another one.
  { grep -v "^$name=" "$keys" || true; printf '%s=%s\n' "$name" "$key"; } > "$keys.new" && mv "$keys.new" "$keys"
  { grep -vE '^([A-Z]+_API_KEY|JANUS_PROVIDER|JANUS_MODEL)=' "$own" || true; printf 'JANUS_PROVIDER=%s\nJANUS_MODEL=%s\n%s=%s\n' "$provider" "$model" "$name" "$key"; } > "$own.new" && mv "$own.new" "$own"
  echo "Saved: $model. Now: $0 up";;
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
