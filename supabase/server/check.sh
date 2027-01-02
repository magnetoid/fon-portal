#!/usr/bin/env bash
# Copies this folder to a server and runs every check there. Use:
#   FON_CHECK_HOST=<ssh name> supabase/server/check.sh [db|app|all|serve|stop]
#   FON_CHECK_HOST=<ssh name> supabase/server/check.sh suite <name> ...     only these from supabase/tests, while you work on them. "login" uses the portal as it was built last
# "serve" also leaves the portal running with sign-in, on port 3430 of the server itself. "stop" ends that.
# It touches only its own folder and the Docker projects "fon-supabase-test" and "fon-supabase-test-2".
set -euo pipefail
host="${FON_CHECK_HOST:?Set FON_CHECK_HOST to the ssh name of the server}"
what="${1:-all}"
dir=/opt/fon-portal-checks
cd "$(dirname "$0")/../.."
ssh -o BatchMode=yes "$host" "mkdir -p $dir"
rsync -az --delete --exclude .git --exclude node_modules --exclude .next --exclude '.env*' --exclude '*.tsbuildinfo' ./ "$host:$dir/"
ssh -o BatchMode=yes -o ServerAliveInterval=15 -o ServerAliveCountMax=4 "$host" bash -s -- "$dir" "$what" "${@:2}" <<'REMOTE'
set -euo pipefail
cd "$1/supabase/server"; what="$2"; only=("${@:3}")
umask 077
secrets=/opt/fon-portal-checks.env
[ -f "$secrets" ] || printf 'DB_PASSWORD=%s\nJWT_SECRET=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" > "$secrets"
dc() { docker compose --env-file "$secrets" "$@"; }
run() { dc run --rm --no-deps -T app sh -c "$1" < /dev/null; }
stop() {
  dc --profile tools rm -sf db auth rest gateway janus model portal google > /dev/null 2>&1 || true
  COMPOSE_PROJECT_NAME=fon-supabase-test-2 dc --profile tools rm -sf db auth rest gateway > /dev/null 2>&1 || true
  docker volume rm -f fon-supabase-test_db fon-supabase-test-2_db > /dev/null 2>&1 || true
}
trap stop EXIT
[ "$what" != stop ] || exit 0
b64() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
pass() { local body; body="$(printf '{"alg":"HS256","typ":"JWT"}' | b64).$(printf '{"role":"%s","exp":4102444800}' "$1" | b64)"; printf %s "$body.$(printf %s "$body" | openssl dgst -sha256 -hmac "$(. "$secrets"; printf %s "$JWT_SECRET")" -binary | b64)"; }
PORTAL_KEY="$(pass anon)" OUTSIDE_KEY="$(pass fon_outside)"; export PORTAL_KEY OUTSIDE_KEY
# A new key pair each time, for the passes that the portal signs for Janus.
pem="$(openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt)"
JANUS_KEY="$(openssl rand -hex 24)" JANUS_SECRET="$(printf '%s\n' "$pem" | base64 -w0)" JANUS_PUBLIC="$(printf '%s\n' "$pem" | openssl pkey -pubout | base64 -w0)"; export JANUS_KEY JANUS_SECRET JANUS_PUBLIC
[ "$what" != serve ] || export PORTAL_PORT=3430
run 'cmp -s package-lock.json node_modules/.lock || { npm ci --no-audit --no-fund && cp package-lock.json node_modules/.lock; }'

# The suites change the same tables, so the second group has a whole database of its own. Then both can run at the same time.
start() {
  dc up -d --wait db < /dev/null
  dc up -d auth < /dev/null
  # The sign-in service makes the auth tables first. Then our tables go in, as on a real project.
  for _ in $(seq 60); do dc exec -T db psql -U postgres -Atc "select to_regclass('auth.identities')" < /dev/null | grep -q identities && break; sleep 1; done
  for file in ../migrations/*.sql ../tests/test-only.sql; do dc exec -T db psql -U postgres -v ON_ERROR_STOP=1 -q -1 < "$file"; done
  dc up -d rest gateway < /dev/null
}
suites() { local x; for x in "$@"; do run "npx vitest run --config supabase/tests/vitest.config.mts $x"; done; }
database() { start; suites access; }
database_2() { start; suites outside files media creative agents connections imports janus personal cv ends channels file-texts page-versions; }
login() {
  dc up -d portal google janus model < /dev/null
  run 'npx vitest run --config supabase/tests/vitest.config.mts login'
}
failed=0; pids=(); logs=$(mktemp -d)
part() { ( set -e; "${@:2}" ) > "$logs/$1" 2>&1 & pids+=("$!:$1"); }
if [ "$what" = suite ]; then
  stop; some() { start; if [ "${only[*]}" = login ]; then dc exec -T db psql -U postgres -qc "insert into public.people (email, name, is_admin) values ('first@fon.test', 'First Admin', true)" < /dev/null; login; else suites "${only[@]}"; fi; }; part database some
elif [ "$what" != app ]; then
  stop
  part database database
  COMPOSE_PROJECT_NAME=fon-supabase-test-2 part database-2 database_2
fi
if [ "$what" != db ] && [ "$what" != suite ]; then
  part tests-1 run 'npx vitest run --maxWorkers=3 --shard=1/2'
  part tests-2 run 'npx vitest run --maxWorkers=3 --shard=2/2'
  part build run 'npm run typecheck && npm run build'
  part janus dc --profile tools build -q janus portal
fi
report() { for p in "${pids[@]}"; do if wait "${p%%:*}"; then echo "ok      ${p#*:}"; else echo "FAILED  ${p#*:}"; failed=1; fi; done; }
report; shown=("${pids[@]}")
# Signing in needs both the database and the built portal.
if [ $failed = 0 ] && [ "$what" != db ] && [ "$what" != suite ] && [ "$what" != app ]; then pids=(); part login login; report; shown+=("${pids[@]}"); fi
for p in "${shown[@]}"; do echo "--- ${p#*:}"; tail -n 120 "$logs/${p#*:}"; done
rm -rf "$logs"; [ "$what" != serve ] || trap - EXIT
exit $failed
REMOTE
