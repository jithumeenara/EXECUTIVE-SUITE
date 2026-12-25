#!/usr/bin/env bash
# Makes the first Global Admin login on this server (installed as executive-suite-first-admin).
#   sudo executive-suite-first-admin <user name> "<Full name>"
# The password is typed at the prompt (not shown, not kept in any file or in the command line).
# It refuses when a Global Admin already exists. It uses the database owner's settings for this one
# command only, and the script scripts/first-admin.mjs of the running version.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "STOPPED: run this with sudo" >&2; exit 1; }
[[ $# -eq 2 ]] || { echo 'Usage: sudo executive-suite-first-admin <user name> "<Full name>"' >&2; exit 2; }
[[ -f /srv/executive-suite/current/scripts/first-admin.mjs ]] || { echo "STOPPED: no version is running yet, or it has no scripts/first-admin.mjs" >&2; exit 1; }
set -a; . /etc/executive-suite/migrate.env; set +a
cd /srv/executive-suite/current
exec runuser -u es-build --preserve-environment -- env HOME=/srv/executive-suite/build node scripts/first-admin.mjs "$1" "$2"
