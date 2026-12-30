#!/usr/bin/env bash
# "once" makes one copy now. Without it, one copy every night at 02:30 UTC.
set -euo pipefail
umask 077
copy() {
  local file="/backups/fon-$(date -u +%Y%m%dT%H%M%SZ).dump"
  # A copy gets its real name only when it is whole and can be read.
  pg_dump -Fc -n auth -n public -n private -n supabase_migrations -f "$file.part" && pg_restore -l "$file.part" > /dev/null && mv "$file.part" "$file"
  find /backups -maxdepth 1 -name 'fon-*.dump' -mtime +14 -delete
  echo "Saved $file"
}
[ "${1:-}" = once ] && { copy; exit; }
trap 'exit 0' TERM
find /backups -name 'fon-*.dump' -mmin -1560 | grep -q . || copy
while true; do
  now=$(date -u +%s); next=$(date -u -d '02:30' +%s); [ "$next" -gt "$now" ] || next=$((next + 86400))
  sleep $((next - now)) & wait $!
  copy || echo "The copy failed" >&2
done
