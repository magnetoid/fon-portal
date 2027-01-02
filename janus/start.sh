#!/usr/bin/env bash
# Writes the settings of Janus from the environment, then starts it in portal mode. Nothing in the settings is secret: keys stay in the environment.
set -euo pipefail
umask 077
: "${API_SERVER_KEY:?}" "${PORTAL_MCP_URL:?}" "${PORTAL_PUBLIC_KEY:?}" "${JANUS_PROVIDER:?}" "${JANUS_MODEL:?}"
mkdir -p "$JANUS_HOME"
printf %s "$PORTAL_PUBLIC_KEY" | base64 -d > "$JANUS_HOME/portal_public.pem"
{
  echo "model:"
  printf '  default: "%s"\n  provider: "%s"\n' "$JANUS_MODEL" "$JANUS_PROVIDER"
  # Only for the tests, where a small program stands in for the AI model.
  [ -z "${JANUS_BASE_URL:-}" ] || printf '  base_url: "%s"\n  api_key: "%s"\n  context_length: 200000\n' "$JANUS_BASE_URL" "only-for-tests-000"
  cat <<YAML
agent:
  max_turns: 25
portal:
  enabled: true
  host: 0.0.0.0
  port: 8642
  pass:
    issuer: https://portal.freaks-of-nature
    audience: janus-portal
    algorithms: [ES256]
    public_key_files: ["$JANUS_HOME/portal_public.pem"]
    leeway_seconds: 30
    max_lifetime_seconds: 600
  mcp:
    url: "$PORTAL_MCP_URL"
    tools: [portal_overview, find_tasks, read_task, save_task, comment_on_task, find_pages, read_page, save_page, find_dates, add_date, find_records, read_record, change_record, propose_import, find_imports]
    timeout_seconds: 60
  limits:
    concurrent_runs_per_user: 2
    concurrent_runs_total: 10
    run_seconds: 300
    tokens_per_run: 400000
    tokens_per_user_per_day: ${JANUS_TOKENS_PER_DAY:-2000000}
YAML
} > "$JANUS_HOME/config.yaml"
exec janus gateway run
