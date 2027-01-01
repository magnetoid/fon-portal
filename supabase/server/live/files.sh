#!/usr/bin/env bash
# A copy of the uploaded files beside the copies of the database. Runs on the server, as root. Commands:
#   setup   start the nightly copy and make one now
#   copy    copy what is new, and compare every file with what the database knows about it
# Files never change once they are complete, so one copy of each is enough. Nothing is ever removed from the copy.
set -euo pipefail
cd "$(dirname "$0")"
umask 077
volume="${FILES_VOLUME:-fon-portal_files}"
copies=/opt/fon-supabase-backups/files

copy() {
  local from list
  from=$(docker volume inspect "$volume" --format '{{.Mountpoint}}')
  mkdir -p "$copies"
  # The list first: a file that is finished during the copy waits for the next night.
  list=$(docker compose --env-file /opt/fon-supabase.env exec -T db psql -U postgres -v ON_ERROR_STOP=1 -qAt -F '  ' -c 'select sha256, id from public.files where ready_at is not null' < /dev/null)
  rsync -a "$from/" "$copies/"
  [ -z "$list" ] || (cd "$copies" && sha256sum --quiet -c - <<< "$list")
  echo "Copied. $(grep -c . <<< "$list" || true) finished files are here and whole."
}
setup() {
  cat > /etc/systemd/system/fon-files.service <<UNIT
[Unit]
Description=Copy of the files uploaded to the FoN portal
After=docker.service
OnFailure=fon-alert@%n.service
[Service]
Type=oneshot
ExecStart=$PWD/files.sh copy
UNIT
  cat > /etc/systemd/system/fon-files.timer <<UNIT
[Unit]
Description=Every night, after the FoN backup
[Timer]
OnCalendar=*-*-* 02:45:00 UTC
Persistent=true
[Install]
WantedBy=timers.target
UNIT
  chmod 644 /etc/systemd/system/fon-files.service /etc/systemd/system/fon-files.timer
  systemctl daemon-reload
  copy
  systemctl enable --now fon-files.timer
}
case "${1:-}" in setup|copy) "$1";; *) sed -n '2,4p' "$0"; exit 1;; esac
