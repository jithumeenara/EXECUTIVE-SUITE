#!/usr/bin/env bash
# Puts a version of Executive Suite on this server:
#   sudo executive-suite-release [branch, tag or commit]     (default: main)
#   sudo executive-suite-release --back                      the version before this one
#
# The new version is built in a folder of its own while the old one keeps running. The database is
# backed up before its changes are made. If the new version does not answer, the old one comes back.
set -euo pipefail
ROOT=/srv/executive-suite
KEEP=4
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf 'STOPPED: %s\n' "$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "run this with sudo"
exec 9>/run/lock/executive-suite-release
flock -n 9 || die "another release is running"

as_app() { runuser -u es -- env HOME="$ROOT" PATH="$PATH" "$@"; }
# The app's settings, only for the command that needs them.
with_env() { local file="$1"; shift; ( set -a; . "$file"; set +a; "$@" ); }
answers() {
  for _ in $(seq 1 40); do
    curl -fsS -m 3 http://127.0.0.1:3000/api/health >/dev/null 2>&1 && return 0
    sleep 1
  done
  return 1
}
switch_to() {
  ln -sfn "$1" "$ROOT/current.new" && mv -Tf "$ROOT/current.new" "$ROOT/current"
  systemctl restart executive-suite-web executive-suite-worker
}
# The version running now; none on the very first release (readlink -f also answers for a missing link).
OLD=""
[[ -L "$ROOT/current" ]] && OLD="$(readlink -f "$ROOT/current")"

if [[ "${1:-}" == --back ]]; then
  BEFORE="$(ls -1d "$ROOT"/releases/*/ | sed 's#/$##' | sort | grep -B1 -Fx "$OLD" | head -n1 || true)"
  [[ -n "$BEFORE" && "$BEFORE" != "$OLD" ]] || die "there is no version before this one"
  switch_to "$BEFORE" && answers || die "the version before this one does not answer; see: journalctl -u executive-suite-web -n 50"
  echo "Back on $(basename "$BEFORE"). The database keeps its changes: they only add."
  exit 0
fi

REF="${1:-main}"
[[ "$REF" =~ ^[A-Za-z0-9._/-]+$ && "$REF" != -* ]] || die "that is not a branch, tag or commit"
say "Getting $REF"
as_app git -C "$ROOT/repo" fetch -q --prune --tags origin '+refs/heads/*:refs/heads/*'
COMMIT="$(as_app git -C "$ROOT/repo" rev-parse --verify -q "$REF^{commit}")" || die "$REF is not in the repository"
NEW="$ROOT/releases/$(date -u +%Y%m%d-%H%M%S)-${COMMIT:0:8}"
as_app mkdir "$NEW"
trap '[[ "$(readlink -f "$ROOT/current" 2>/dev/null)" == "$NEW" ]] || rm -rf "$NEW"' EXIT
as_app git -C "$ROOT/repo" archive "$COMMIT" | as_app tar -x -C "$NEW"

say "Building (the app keeps running)"
cd "$NEW"
as_app npm ci --no-audit --no-fund --silent
with_env /etc/executive-suite/app.env runuser -u es -- env HOME="$ROOT" NODE_ENV=production npm run build
as_app node scripts/check-browser-words.mjs .next || die "the browser files name a hidden role, so nothing was changed"

if [[ -n "$OLD" ]]; then
  say "Backup before the change"
  systemctl start executive-suite-backup@night.service || die "the backup failed, so nothing was changed; see: journalctl -u executive-suite-backup@night -n 30"
fi
say "Database"
with_env /etc/executive-suite/migrate.env runuser -u es -- env HOME="$ROOT" npx prisma migrate deploy

say "Switching over"
switch_to "$NEW"
if ! answers; then
  journalctl -u executive-suite-web -n 30 --no-pager || true
  if [[ -n "$OLD" ]]; then
    switch_to "$OLD"
    answers && die "the new version did not answer; the old one is back"
  fi
  die "the app does not answer"
fi
# The last few versions stay, for --back.
# (grep finds nothing to remove on the first releases: that is not an error.)
ls -1d "$ROOT"/releases/*/ | sed 's#/$##' | sort -r | tail -n +$((KEEP + 1)) | { grep -vFx -e "$NEW" -e "${OLD:-none}" || true; } | xargs -r rm -rf
echo "Running: $(basename "$NEW")"
