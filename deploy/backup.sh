#!/usr/bin/env bash
# Nightly encrypted copy of the Executive Suite database (this server only).
# Runs as the postgres user (systemd: executive-suite-backup.service), over the local socket.
# File: /var/backups/executive-suite/es-<UTC time>.dump.gpg  (pg_dump custom format, gpg AES-256).
# The key is /etc/executive-suite-backup/backup.key (made by setup-server.sh; keep a copy AWAY from
# the server). Keeps the newest 14 files (never fewer than 3). The uploads folder is NOT in it.
#
# Open one:  gpg --batch --pinentry-mode loopback --passphrase-file KEYFILE -d FILE | pg_restore -l | head
set -euo pipefail
DIR=/var/backups/executive-suite
KEY=/etc/executive-suite-backup/backup.key
DB=executive_suite_mp
export PGPORT="$(cat /etc/executive-suite-backup/pgport 2>/dev/null || echo 5432)"
KEEP_DAYS=14
KEEP_MIN=3
umask 077
[[ -s "$KEY" ]] || { echo "no backup key at $KEY" >&2; exit 1; }
NAME="es-$(date -u +%Y%m%dT%H%M%SZ).dump.gpg"
OUT="$DIR/$NAME"
# gpg wants a home it can write to; the service sees every other folder read-only.
export GNUPGHOME="$(mktemp -d)"

# The System page shows the last backup: "backup" with its size, or "backup-failed". Only this one
# row is written, and a database that cannot be reached never spoils the copy itself.
tell() {
  psql -X -q -v ON_ERROR_STOP=1 -v name="$1" -v detail="$2" --dbname="$DB" >/dev/null 2>&1 <<'SQL' || true
INSERT INTO worker_heartbeats ("name", "startedAt", "beatAt", "detail")
VALUES (:'name', now() AT TIME ZONE 'utc', now() AT TIME ZONE 'utc', :'detail')
ON CONFLICT ("name") DO UPDATE SET "startedAt" = EXCLUDED."startedAt", "beatAt" = EXCLUDED."beatAt", "detail" = EXCLUDED."detail";
SQL
}
finish() {
  local code=$?
  rm -f "$OUT.part"
  rm -rf "$GNUPGHOME"
  [[ $code -eq 0 ]] || tell backup-failed "$code"
}
trap finish EXIT

# The recordings of the mascot are made anew; the table itself is in the copy.
pg_dump --format=custom --no-owner --exclude-table-data=voice_lines --dbname="$DB" \
  | gpg --batch --yes --quiet --pinentry-mode loopback --symmetric --cipher-algo AES256 \
        --passphrase-file "$KEY" -o "$OUT.part"
# Proof that it opens to the end and holds a table list, before it counts as a backup (pg_restore
# stops after the list: the rest is read too, or gpg would report a broken pipe).
gpg --batch --quiet --pinentry-mode loopback --passphrase-file "$KEY" -d "$OUT.part" | { pg_restore -l >/dev/null && cat >/dev/null; }
mv "$OUT.part" "$OUT"
tell backup "$(stat -c %s "$OUT")"
echo "Backup written: $NAME ($(stat -c %s "$OUT") bytes)"

# Old ones: older than KEEP_DAYS, but the newest KEEP_MIN always stay.
mapfile -t ALL < <(ls -1t "$DIR"/es-*.dump.gpg 2>/dev/null)
for ((i = KEEP_MIN; i < ${#ALL[@]}; i++)); do
  [[ -n "$(find "${ALL[$i]}" -mtime "+$KEEP_DAYS" 2>/dev/null)" ]] && rm -f -- "${ALL[$i]}"
done
exit 0
