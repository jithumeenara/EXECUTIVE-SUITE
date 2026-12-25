#!/usr/bin/env bash
# Puts a version of Executive Suite (MP / MLA edition) on this server:
#   sudo executive-suite-release [branch, tag or commit]    (default: mp-mla)
#   sudo executive-suite-release --tar FILE.tar.gz          a copy of the code made with `git archive`
#   sudo executive-suite-release --back                     the version before this one
#
# The new version is built in a folder of its own while the old one keeps running. The database is
# backed up before it is changed. The switch is one atomic link change. If the new version does not
# answer, the old one comes back. Migrations only add (see docs/DEPLOY.md, "Going back").
#
# Installing: the build needs the dev tools (typescript, tailwind), so this runs a full `npm ci`.
# `npm ci --omit=dev` is never used on the server (it would fail: "prisma" is a devDependency while
# postinstall runs `prisma generate`).
set -euo pipefail
ROOT=/srv/executive-suite
KEEP=4
PORT=3002
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf 'STOPPED: %s\n' "$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "run this with sudo"
[[ -e /etc/executive-suite/.mp-edition ]] || die "this server is not set up for the new edition (run deploy/setup-server.sh)"
exec 9>/run/lock/executive-suite-release
flock -n 9 || die "another release is running"

as_build() { runuser -u es-build -- env HOME="$ROOT/build" PATH="$PATH" "$@"; }
# The app's settings, only for the command that needs them (never printed).
with_env() { local file="$1"; shift; ( set -a; . "$file"; set +a; "$@" ); }
db() { ( cd / && runuser -u postgres -- psql -X -v ON_ERROR_STOP=1 -p "$(cat /etc/executive-suite-backup/pgport)" -d executive_suite_mp "$@" ); }
answers() {
  # /login is public and reads the database, so a 200 means the web app and the database both work.
  for _ in $(seq 1 45); do
    curl -fsS -m 4 -o /dev/null "http://127.0.0.1:$PORT/login" 2>/dev/null && return 0
    sleep 1
  done
  return 1
}
worker_up() { sleep 3; systemctl is-active -q executive-suite-worker; }
switch_to() {
  ln -sfn "$1" "$ROOT/current.new" && mv -Tf "$ROOT/current.new" "$ROOT/current"
  systemctl restart executive-suite-web executive-suite-worker
}
OLD=""
[[ -L "$ROOT/current" ]] && OLD="$(readlink -f "$ROOT/current")"

if [[ "${1:-}" == --back ]]; then
  BEFORE="$(ls -1d "$ROOT"/releases/*/ | sed 's#/$##' | sort | grep -B1 -Fx "$OLD" | head -n1 || true)"
  [[ -n "$BEFORE" && "$BEFORE" != "$OLD" ]] || die "there is no version before this one"
  switch_to "$BEFORE" && answers || die "the version before this one does not answer; see: journalctl -u executive-suite-web -n 50"
  echo "Back on $(basename "$BEFORE"). The database keeps its changes: they only add."
  exit 0
fi

NEW=""
trap '[[ -z "$NEW" || "$(readlink -f "$ROOT/current" 2>/dev/null)" == "$NEW" ]] || rm -rf "$NEW"' EXIT
STAMP="$(date -u +%Y%m%d-%H%M%S)"
if [[ "${1:-}" == --tar ]]; then
  TAR="${2:-}"; [[ -f "$TAR" ]] || die "give the file: --tar /path/to/code.tar.gz"
  NEW="$ROOT/releases/$STAMP-tar"
  install -d -o es-build -g es -m 750 "$NEW"
  as_build tar -xz -C "$NEW" < "$TAR"
else
  REF="${1:-mp-mla}"
  [[ "$REF" =~ ^[A-Za-z0-9._/-]+$ && "$REF" != -* ]] || die "that is not a branch, tag or commit"
  [[ -d "$ROOT/build/repo" ]] || die "no repository on this server. Use --tar, or run setup-server.sh with a repo address."
  say "Getting $REF"
  as_build git -C "$ROOT/build/repo" fetch -q --prune --tags origin '+refs/heads/*:refs/heads/*'
  COMMIT="$(as_build git -C "$ROOT/build/repo" rev-parse --verify -q "$REF^{commit}")" || die "$REF is not in the repository"
  NEW="$ROOT/releases/$STAMP-${COMMIT:0:8}"
  install -d -o es-build -g es -m 750 "$NEW"
  as_build git -C "$ROOT/build/repo" archive "$COMMIT" | as_build tar -x -C "$NEW"
fi
[[ -f "$NEW/package.json" && -f "$NEW/prisma/schema.prisma" ]] || die "that is not the Executive Suite code (no package.json or prisma/schema.prisma)"
grep -q '"name": "executive-suite-mp"' "$NEW/package.json" || die "this is not the MP / MLA edition (package.json name)"

migrate() {
  say "Database (migrate deploy, as the owner role)"
  with_env /etc/executive-suite/migrate.env runuser -u es-build -- env HOME="$ROOT/build" PATH="$PATH" "$NEW/node_modules/.bin/prisma" migrate deploy --config "$NEW/prisma7.config.ts"
  # The audit log must stay append-only for the app's role: close it again and prove it.
  # Over the local socket as postgres: no password on a command line.
  local bad
  db -q -c "REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM es_app"
  bad="$(db -At -c "SELECT has_table_privilege('es_app', 'audit_logs', 'UPDATE') OR has_table_privilege('es_app', 'audit_logs', 'DELETE') OR has_table_privilege('es_app', 'audit_logs', 'TRUNCATE')")"
  [[ "$bad" == f ]] || die "the app role can still change the audit log. Not switching over."
}

say "Installing (the app keeps running)"
cd "$NEW"
as_build npm ci --no-audit --no-fund --silent

# On the very first release the database is empty: its tables must exist before a build that might read it.
FIRST=0; [[ -z "$OLD" ]] && FIRST=1
[[ $FIRST == 1 ]] && migrate

say "Building"
with_env /etc/executive-suite/app.env runuser -u es-build -- env HOME="$ROOT/build" PATH="$PATH" NODE_ENV=production npm run build
if [[ -f scripts/check-browser-words.mjs ]]; then as_build node scripts/check-browser-words.mjs .next || die "the browser files name a hidden role, so nothing was changed"; fi

# From here on the running app can write only to .next: not to the scripts that are later run with the
# database owner's settings.
chown -R root:es "$NEW" && chmod -R g+rX,o-rwx "$NEW" && chown -R es:es "$NEW/.next"

if [[ $FIRST == 0 ]]; then
  say "Backup before the change"
  systemctl start executive-suite-backup.service || die "the backup failed, so nothing was changed; see: journalctl -u executive-suite-backup -n 30"
  migrate
fi

say "Switching over"
switch_to "$NEW"
if ! answers || ! worker_up; then
  journalctl -u executive-suite-web -u executive-suite-worker -n 40 --no-pager || true
  if [[ -n "$OLD" ]]; then
    switch_to "$OLD"
    answers && die "the new version did not answer; the old one is back"
  fi
  die "the app does not answer"
fi
# The last few versions stay, for --back.
ls -1d "$ROOT"/releases/*/ | sed 's#/$##' | sort -r | tail -n +$((KEEP + 1)) | { grep -vFx -e "$NEW" -e "${OLD:-none}" || true; } | xargs -r rm -rf
echo "Running: $(basename "$NEW")"
