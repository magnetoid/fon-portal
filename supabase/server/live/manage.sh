#!/usr/bin/env bash
# Runs on the server, in /opt/fon-supabase/server/live. Commands:
#   up                               start everything and add new migrations
#   invite <email> <name> [admin]    add a person and print a link to set a password, also for a forgotten one
#   backup                           make a copy now
#   test-restore [file]              put the newest copy, or this one, into an empty database and compare
#   repeat-erasures [folder]         after restoring an older copy: delete again what was deleted since, before anybody uses it
#   portal-env                       write the settings of the portal to /opt/fon-supabase-portal.env
set -euo pipefail
cd "$(dirname "$0")"
umask 077
secrets=/opt/fon-supabase.env
backups=/opt/fon-supabase-backups
image=public.ecr.aws/supabase/postgres:17.12.0.000
dc() { docker compose --env-file "$secrets" "$@"; }
sql() { dc exec -T db psql -U postgres -v ON_ERROR_STOP=1 -qAt "$@"; }
b64() { openssl base64 -A | tr '+/' '-_' | tr -d '='; }
pass() { # role, seconds
  local body; body="$(printf '{"alg":"HS256","typ":"JWT"}' | b64).$(printf '{"role":"%s","iss":"fon","exp":%s}' "$1" $(($(date +%s) + $2)) | b64)"
  printf '%s.%s' "$body" "$(printf %s "$body" | openssl dgst -sha256 -hmac "$JWT_SECRET" -binary | b64)"
}
if [ ! -f "$secrets" ]; then
  # New secrets beside an old database would lock everybody out of it.
  if docker volume inspect fon-supabase_data > /dev/null 2>&1; then echo "The database exists but $secrets is missing. Put it back first." >&2; exit 1; fi
  printf 'DB_PASSWORD=%s\nJWT_SECRET=%s\nPORTAL_URL=%s\nPORTAL_NETWORK=%s\n' "$(openssl rand -hex 24)" "$(openssl rand -hex 32)" "${PORTAL_URL:?Set PORTAL_URL the first time}" "${PORTAL_NETWORK:?Set PORTAL_NETWORK the first time}" > "$secrets"
fi
set -a; . "$secrets"; set +a

case "${1:-}" in
up)
  mkdir -p "$backups"
  dc up -d --wait db < /dev/null
  dc up -d auth < /dev/null
  for _ in $(seq 60); do [ "$(sql -c "select to_regclass('auth.identities') is not null" < /dev/null)" = t ] && break; sleep 1; done
  sql -c "create schema if not exists supabase_migrations; create table if not exists supabase_migrations.schema_migrations (version text primary key, name text, statements text[]);" < /dev/null
  for file in ../../migrations/*.sql; do
    name=$(basename "$file" .sql); version=${name%%_*}
    [ -z "$(sql -c "select 1 from supabase_migrations.schema_migrations where version = '$version'" < /dev/null)" ] || continue
    { cat "$file"; echo "; insert into supabase_migrations.schema_migrations (version, name) values ('$version', '${name#*_}'); notify pgrst, 'reload schema';"; } | sql -1
    echo "Added $name"
  done
  dc up -d --wait < /dev/null
  dc ps --format '{{.Service}} {{.Status}}';;
invite)
  email=$(printf %s "${2:?email}" | tr 'A-Z' 'a-z'); name="${3:?name}"; admin=false; [ "${4:-}" = admin ] && admin=true
  [[ "$email" =~ ^[a-z0-9._%+-]+@[a-z0-9.-]+$ ]] || { echo "That is not an email." >&2; exit 1; }
  # An existing person keeps the name and rights they have.
  sql -v email="$email" -v name="$name" -v admin="$admin" <<< "insert into public.people (email, name, is_admin) values (:'email', :'name', :'admin') on conflict (email) do nothing;"
  known=$(sql -v email="$email" <<< "select count(*) from auth.users where lower(email) = :'email' and email_confirmed_at is not null;")
  type=invite; [ "$known" = 0 ] || type=recovery
  answer=$(printf 'header = "Authorization: Bearer %s"\n' "$(pass service_role 60)" | dc exec -T gateway curl -sS -K - -H 'Content-Type: application/json' -d "{\"type\":\"$type\",\"email\":\"$email\"}" http://auth:9999/admin/generate_link)
  token=$(printf %s "$answer" | grep -oE '"hashed_token":"[^"]+"' | cut -d'"' -f4) || { echo "No link was made: $(printf %s "$answer" | cut -c1-200)" >&2; exit 1; }
  # What comes after # never reaches a server or its logs.
  echo "$PORTAL_URL/set-password#$type.$token";;
backup) dc exec -T backup bash /backup.sh once < /dev/null;;
test-restore)
  file="${2:-$(ls -t "$backups"/fon-*.dump | head -1)}"; box=fon-supabase-restore-test
  stop() { docker rm -fv "$box" > /dev/null 2>&1 || true; }; stop; trap stop EXIT
  docker run -d --name "$box" --network none --memory 1g -e POSTGRES_PASSWORD=restore-test -e JWT_SECRET=restore-test "$image" > /dev/null
  in_box() { docker exec -i "$box" "$@"; }
  for _ in $(seq 60); do in_box pg_isready -qU postgres -h 127.0.0.1 < /dev/null && break; sleep 1; done
  in_box psql -qU supabase_admin -d postgres -v ON_ERROR_STOP=1 -c 'drop schema if exists auth, public cascade; create role fon_outside nologin;' < /dev/null 2> /dev/null
  in_box pg_restore -U supabase_admin -d postgres --exit-on-error < "$file"
  count="select 'people ' || count(*) from public.people union all select 'sign-ins ' || count(*) from auth.users union all select 'joined ' || count(*) from public.people p join auth.users u on u.id = p.user_id union all select 'functions ' || count(*) from public.portal_functions union all select 'events ' || count(*) from public.events union all select 'work ' || count(*) from public.work union all select 'comments ' || count(*) from public.work_comments union all select 'records ' || count(*) from public.records union all select 'feedback ' || count(*) || ' ' || count(picture) from public.feedback union all select 'pages ' || count(*) from public.pages union all select 'page comments ' || count(*) from public.page_comments union all select 'dates ' || count(*) from public.calendar_dates union all select 'channels ' || count(*) from public.chat_rooms union all select 'messages ' || count(*) from public.chat_messages union all select 'cases and purchases ' || kind || ' ' || count(*) from public.business_records group by kind union all select 'changes ' || count(*) from public.record_changes union all select 'portal links ' || count(*) from public.portal_keys union all select 'portal drafts ' || count(*) from public.portal_drafts union all select 'files ' || count(*) || ' ' || coalesce(sum(size), 0) from public.files union all select 'file uses ' || count(*) from public.file_uses union all select 'page links ' || count(*) from public.page_links union all select 'reports ' || kind || ' ' || count(*) from public.report_records group by kind union all select 'password links ' || count(*) from public.staff_keys union all select 'agent keys ' || count(*) from public.agent_keys union all select 'policies ' || count(*) from pg_policies where schemaname = 'public' union all select 'triggers ' || count(*) from pg_trigger where not tgisinternal and tgrelid::regclass::text ~ '^(auth.users|people|public.people|memberships|grants|preset_rights)' union all select 'rights ' || md5(string_agg(relname || relacl::text || relrowsecurity, ',' order by relname)) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r'"
  live=$(sql -c "$count" < /dev/null); copy=$(in_box psql -qAtU postgres -d postgres -c "$count" < /dev/null)
  echo "$copy"; [ "$live" = "$copy" ] && echo "The copy $(basename "$file") is the same as the live database." || { echo "DIFFERENT. Live:"; echo "$live"; exit 1; };;
repeat-erasures)
  folder="${2:-$(docker volume inspect "${FILES_VOLUME:-fon-portal_files}" --format '{{.Mountpoint}}')/erasures}"
  ls "$folder"/*.json > /dev/null 2>&1 || { echo "Nothing was ever deleted, or $folder is the wrong folder."; exit 0; }
  { echo 'create temporary table logs (log jsonb);'
    for file in "$folder"/*.json; do printf 'insert into logs values ($fonlog$%s$fonlog$);\n' "$(cat "$file")"; done
    echo "select 'Deletion ' || (log ->> 'id') || ': ' || private.repeat_erasure(log) from logs order by (log ->> 'id')::bigint;"; } | sql;;
portal-env)
  printf 'SUPABASE_URL=http://fon-supabase:8000\nSUPABASE_PUBLISHABLE_KEY=%s\nSUPABASE_OUTSIDE_KEY=%s\nFILES_DIR=/data\nVISITOR_ADDRESS_HEADER=x-real-ip\n' "$(pass anon 315360000)" "$(pass fon_outside 315360000)" > /opt/fon-supabase-portal.env
  echo "Written to /opt/fon-supabase-portal.env";;
*) sed -n '2,9p' "$0"; exit 1;;
esac
