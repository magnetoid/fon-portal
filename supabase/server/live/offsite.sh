#!/usr/bin/env bash
# An encrypted copy of the newest backup in Cloudflare R2. Runs on the server, as root. Commands:
#   setup          ask for the bucket and its key, send the first copy, test it, and start the nightly copy
#   send           send the newest copy now, fetch it back and compare
#   test-restore   fetch the newest copy from R2, put it into an empty database and compare with the live one
set -euo pipefail
cd "$(dirname "$0")"
umask 077
config="${OFFSITE_CONFIG:-/opt/fon-supabase-offsite.env}"
backups=/opt/fon-supabase-backups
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

send() {
  local file name
  file=$(find "$backups" -maxdepth 1 -name 'fon-*.dump' -mmin -1560 | sort | tail -1)
  [ -n "$file" ] || { echo "There is no copy from the last 26 hours to send." >&2; return 1; }
  name=$(basename "$file").gpg
  crypt --symmetric --cipher-algo AES256 --compress-algo none -o "$work/$name" "$file"
  r2 "/$name" -T "/work/$name"
  r2 "/$name" -o /work/back.gpg
  crypt --decrypt -o "$work/back.dump" "$work/back.gpg"
  cmp "$file" "$work/back.dump"
  echo "Sent $name, and it opens again."
}
restore() {
  local name
  name=$(r2 "/?list-type=2&prefix=fon-" | grep -oE '<Key>fon-[0-9TZ]+\.dump\.gpg</Key>' | sed -E 's/<[^>]+>//g' | sort | tail -1)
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
[Service]
Type=oneshot
ExecStart=$PWD/offsite.sh send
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
  chmod 644 /etc/systemd/system/fon-offsite.service /etc/systemd/system/fon-offsite.timer
  systemctl daemon-reload
  systemctl enable --now fon-offsite.timer
}
setup() {
  local endpoint bucket id secret pass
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
  printf 'R2_ENDPOINT=%s\nR2_BUCKET=%s\nR2_KEY_ID=%s\nR2_SECRET=%s\nBACKUP_PASSPHRASE=%s\n' "$endpoint" "$bucket" "$id" "$secret" "$pass" > "$config"
  load; send; restore; nightly
  printf '\nThe nightly copy is on. Without this passphrase nobody can open the copies.\nSave it in your password manager now, and do not send it to anybody:\n\n%s\n\n' "$pass"
  read -rp "Press Enter when it is saved. The screen is then cleared. "; clear
}

case "${1:-}" in
setup) setup;;
send) load; send;;
test-restore) load; restore;;
*) sed -n '2,5p' "$0"; exit 1;;
esac
