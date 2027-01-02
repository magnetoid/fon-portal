#!/usr/bin/env bash
# Encrypted copies of the newest backup and of the uploaded files in Cloudflare R2. Runs on the server, as root. Commands:
#   setup                    ask for the bucket and its key, send the first copy, test it, and start the nightly copy
#   send                     send the newest copy and the new files now, fetch each back and compare
#   test-restore             fetch the newest copy from R2, put it into an empty database and compare with the live one
#   restore-files <folder>   fetch every uploaded file the database knows into an empty folder, and compare
#   alerts <to> <from>       send an email when a nightly copy fails, and one now as a test
#                            "from" must be at a domain whose SPF record names this server, or Gmail refuses it
set -euo pipefail
cd "$(dirname "$0")"
umask 077
config="${OFFSITE_CONFIG:-/opt/fon-supabase-offsite.env}"
backups=/opt/fon-supabase-backups
volume="${FILES_VOLUME:-fon-portal_files}"
image=public.ecr.aws/supabase/postgres:17.12.0.000
work=$(mktemp -d); trap 'rm -rf "$work"' EXIT
mkdir "$work/gpg"

load() { [ -f "$config" ] || { echo "Run setup first." >&2; exit 1; }; . "$config"; }
# The curl of the server is too old to sign for R2, so this uses the one in the database image. The key goes in through stdin.
r2() { # path, curl options
  printf 'user = "%s:%s"\n' "$R2_KEY_ID" "$R2_SECRET" | docker run --rm -i --user 0 --network "${OFFSITE_NETWORK:-bridge}" -v "$work:/work" --entrypoint curl "$image" \
    -sS --fail --connect-timeout 20 --max-time 900 --aws-sigv4 aws:amz:auto:s3 -K - "${@:2}" "$R2_ENDPOINT/$R2_BUCKET$1"
}
crypt() { gpg --homedir "$work/gpg" --batch --quiet --no-tty --pinentry-mode loopback --passphrase-file <(printf %s "$BACKUP_PASSPHRASE") "$@"; }
# Every name in R2 that starts like this. R2 answers with at most 1000 at a time, in order.
names() { # start
  local page after=""
  while true; do
    page=$(r2 "/?list-type=2&prefix=$1${after:+&start-after=${after//\//%2F}}") || return 1
    after=$(grep -oE '<Key>[^<]+</Key>' <<< "$page" | sed -E 's/<[^>]+>//g' | tee -a "$work/names" | tail -1) || true
    grep -q '<IsTruncated>true' <<< "$page" && [ -n "$after" ] || break
  done
  sort -u "$work/names"; rm "$work/names"
}
# The fingerprint and the id of every finished file.
known() { docker compose --env-file /opt/fon-supabase.env exec -T db psql -U postgres -v ON_ERROR_STOP=1 -qAt -F ' ' -c 'select sha256, id from public.files where ready_at is not null order by ready_at' < /dev/null; }
opens() { [ "$(crypt --decrypt "$1" | sha256sum | cut -d' ' -f1)" = "$2" ]; } # encrypted file, fingerprint

send() { local bad=0 job; for job in send_database send_files send_erasures delete_erased; do (set -e; $job) & wait $! || bad=1; done; return $bad; }
sql() { docker compose --env-file /opt/fon-supabase.env exec -T db psql -U postgres -v ON_ERROR_STOP=1 -qAt "$@"; }
send_database() {
  local file name there
  file=$(find "$backups" -maxdepth 1 -name 'fon-*.dump' -mmin -1560 | sort | tail -1)
  [ -n "$file" ] || { echo "There is no copy from the last 26 hours to send." >&2; return 1; }
  name=$(basename "$file").gpg
  there=$(names "$name")
  # R2 refuses to replace a copy, so the same one is not sent twice.
  [ -z "$there" ] || { echo "$name is already in R2."; return 0; }
  crypt --symmetric --cipher-algo AES256 --compress-algo none -o "$work/$name" "$file"
  r2 "/$name" -T "/work/$name"
  r2 "/$name" -o /work/back.gpg
  crypt --decrypt -o "$work/back.dump" "$work/back.gpg"
  cmp "$file" "$work/back.dump"
  rm "$work/$name" "$work/back.gpg" "$work/back.dump"
  echo "Sent $name, and it opens again."
}
# A finished file never changes, so it is sent once. One bad file does not stop the others.
send_files() {
  local from list there sum id sent=0 bad=0
  from=$(docker volume inspect "$volume" --format '{{.Mountpoint}}')
  list=$(known); there=$(names files)
  while read -r sum id; do
    [ -n "$id" ] && ! grep -qxF "files/$id.gpg" <<< "$there" || continue
    rm -f "$work/file.gpg" "$work/back.gpg"
    if crypt --symmetric --cipher-algo AES256 --compress-algo none -o "$work/file.gpg" "$from/$id" && opens "$work/file.gpg" "$sum" \
      && r2 "/files/$id.gpg" -T /work/file.gpg && r2 "/files/$id.gpg" -o /work/back.gpg && cmp "$work/file.gpg" "$work/back.gpg"; then sent=$((sent + 1))
    else echo "The file $id was not sent." >&2; bad=$((bad + 1)); fi
  done <<< "$list"
  rm -f "$work/file.gpg" "$work/back.gpg"
  echo "Files: $sent new in R2, $bad not sent, $(grep -c . <<< "$list" || true) in the portal."
  [ "$bad" = 0 ]
}
# What was deleted with somebody's personal data, without their name. A database restored from before that day needs it.
send_erasures() {
  local from file name there
  from=$(docker volume inspect "$volume" --format '{{.Mountpoint}}')/erasures
  there=$(names erasures)
  for file in "$from"/*.json; do
    [ -e "$file" ] || continue
    name=erasures/$(basename "$file").gpg
    ! grep -qxF "$name" <<< "$there" || continue
    rm -f "$work/log.gpg"; crypt --symmetric --cipher-algo AES256 -o "$work/log.gpg" "$file"
    r2 "/$name" -T /work/log.gpg
  done
  rm -f "$work/log.gpg"
}
# R2 refuses to delete anything for 30 days, so this asks again every night until the file is gone.
delete_erased() {
  local there id days waiting=0 late=0
  there=$(names files)
  while read -r id days; do
    [[ "$id" =~ ^[0-9a-f-]{36}$ ]] || continue
    if ! grep -qxF "files/$id.gpg" <<< "$there" || r2 "/files/$id.gpg" -X DELETE 2> /dev/null; then sql -c "update public.erased_files set offsite_gone_at = now() where id = '$id'" < /dev/null
    else waiting=$((waiting + 1)); [ "$days" -lt 35 ] || late=$((late + 1)); fi
  done <<< "$(sql -F ' ' -c "select id, extract(day from now() - at)::int from public.erased_files where offsite_gone_at is null" < /dev/null)"
  echo "Deleted files: $waiting wait until R2 lets them go."
  [ "$late" = 0 ] || { echo "$late of them should be gone by now." >&2; return 1; }
}
restore_files() { # folder
  local list sum id good=0 bad=0
  mkdir -p "$1"; [ -z "$(ls -A "$1")" ] || { echo "$1 is not empty." >&2; return 1; }
  list=$(known)
  while read -r sum id; do
    [ -n "$id" ] || continue
    if r2 "/files/$id.gpg" -o /work/back.gpg && opens "$work/back.gpg" "$sum" && crypt --decrypt -o "$1/$id" "$work/back.gpg"; then good=$((good + 1))
    else echo "The file $id did not come back whole." >&2; bad=$((bad + 1)); fi
    rm -f "$work/back.gpg"
  done <<< "$list"
  mkdir -p "$1/erasures"
  while read -r id; do [ -z "$id" ] || { r2 "/$id" -o /work/back.gpg; crypt --decrypt -o "$1/erasures/$(basename "$id" .gpg)" "$work/back.gpg"; rm -f "$work/back.gpg"; }; done <<< "$(names erasures)"
  echo "$good files are back in $1 and whole, $bad are not."
  [ "$bad" = 0 ]
}
restore() {
  local name
  name=$(names fon- | grep -E '^fon-[0-9TZ]+\.dump\.gpg$' | tail -1)
  [ -n "$name" ] || { echo "There is no copy in R2." >&2; return 1; }
  r2 "/$name" -o /work/restore.gpg
  crypt --decrypt -o "$work/${name%.gpg}" "$work/restore.gpg"
  ./manage.sh test-restore "$work/${name%.gpg}"
}
nightly() {
  cat > /etc/systemd/system/fon-offsite.service <<UNIT
[Unit]
Description=Encrypted FoN backup to Cloudflare R2
After=docker.service network-online.target
OnFailure=fon-alert@%n.service
[Service]
Type=oneshot
ExecStart=$PWD/offsite.sh send
UNIT
  # Also used by the copy of the files on the server: see files.sh.
  cat > /etc/systemd/system/fon-alert@.service <<UNIT
[Unit]
Description=Email that %i failed
[Service]
Type=oneshot
ExecStart=$PWD/offsite.sh alert %i
UNIT
  # The copy on the server is made at 02:30 UTC.
  cat > /etc/systemd/system/fon-offsite.timer <<UNIT
[Unit]
Description=Every night, after the FoN backup
[Timer]
OnCalendar=*-*-* 03:00:00 UTC
Persistent=true
[Install]
WantedBy=timers.target
UNIT
  chmod 644 /etc/systemd/system/fon-offsite.service /etc/systemd/system/fon-offsite.timer /etc/systemd/system/fon-alert@.service
  systemctl daemon-reload
  systemctl enable --now fon-offsite.timer
}
alert() { # what failed
  [ -n "${ALERT_EMAIL:-}" ] || { echo "No address for alerts. Run: offsite.sh alerts <to> <from>" >&2; return 1; }
  printf 'A nightly backup of the FoN portal did not finish: %s\n\nThe portal itself is not affected. To see why, on the server:\n\n  journalctl -u %s -n 30\n\nAfter the repair, try again:\n\n  systemctl start %s\n' "$1" "$1" "$1" | mail -r "$ALERT_FROM" -s "FoN portal: backup failed" "$ALERT_EMAIL"
}
alerts() { # to, from
  local address
  for address in "${1:-}" "${2:-}"; do
    [[ "$address" =~ ^[^[:space:]@\'\"\$\`\\-][^[:space:]@\'\"\$\`\\]*@[A-Za-z0-9.-]+$ ]] || { echo "Give two email addresses: to and from." >&2; return 1; }
  done
  sed -i '/^ALERT_/d' "$config"; printf "ALERT_EMAIL='%s'\nALERT_FROM='%s'\n" "$1" "$2" >> "$config"
  nightly
  printf 'This is a test. From now on you get an email here when a nightly backup of the FoN portal fails.\n' | mail -r "$2" -s "FoN portal: backup alerts are on" "$1"
  echo "Alerts go to $1. A test email is on its way."
}
setup() {
  local endpoint bucket id secret pass email
  read -rp "S3 address (https://....r2.cloudflarestorage.com): " endpoint
  [[ "$endpoint" =~ ^(https://[a-z0-9]+(\.[a-z]+)?\.r2\.cloudflarestorage\.com)(/.*)?$ ]] || { echo "That is not an R2 address." >&2; return 1; }
  endpoint="${BASH_REMATCH[1]}"
  read -rp "Bucket name: " bucket
  [[ "$bucket" =~ ^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$ ]] || { echo "That is not a bucket name." >&2; return 1; }
  read -rp "Access Key ID: " id
  read -rsp "Secret Access Key (it stays hidden): " secret; echo
  [[ "$id" =~ ^[A-Za-z0-9]+$ && "$secret" =~ ^[A-Za-z0-9]+$ ]] || { echo "The key has characters that do not belong there." >&2; return 1; }
  # A new passphrase would make the copies already sent unreadable with it, so keep the old one.
  pass=$([ ! -f "$config" ] || (. "$config"; printf %s "$BACKUP_PASSPHRASE")); [ -n "$pass" ] || pass=$(openssl rand -hex 32)
  email=$([ ! -f "$config" ] || grep '^ALERT_' "$config" || true)
  printf 'R2_ENDPOINT=%s\nR2_BUCKET=%s\nR2_KEY_ID=%s\nR2_SECRET=%s\nBACKUP_PASSPHRASE=%s\n' "$endpoint" "$bucket" "$id" "$secret" "$pass" > "$config"
  [ -z "$email" ] || echo "$email" >> "$config"
  load; send; restore; nightly
  printf '\nThe nightly copy is on. Without this passphrase nobody can open the copies.\nSave it in your password manager now, and do not send it to anybody:\n\n%s\n\n' "$pass"
  read -rp "Press Enter when it is saved. The screen is then cleared. "; clear
}

case "${1:-}" in
setup) setup;;
send) load; send;;
test-restore) load; restore;;
restore-files) load; restore_files "${2:?Name an empty folder}";;
alerts) load; alerts "${2:-}" "${3:-}";;
alert) load; alert "${2:?}";;
*) sed -n '2,8p' "$0"; exit 1;;
esac
