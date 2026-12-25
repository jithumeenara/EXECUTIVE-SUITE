#!/usr/bin/env bash
# The way back in when a login's phone and spare codes are both lost (installed as
# executive-suite-two-step-off):
#   sudo executive-suite-two-step-off <user name>
# Turns two-step sign-in off for that login and signs it out everywhere. The password stays.
set -euo pipefail
[[ $EUID -eq 0 ]] || { echo "STOPPED: run this with sudo" >&2; exit 1; }
[[ $# -eq 1 ]] || { echo 'Usage: sudo executive-suite-two-step-off <user name>' >&2; exit 2; }
[[ -f /srv/executive-suite/current/scripts/two-step-off.mjs ]] || { echo "STOPPED: no version is running yet" >&2; exit 1; }
set -a; . /etc/executive-suite/migrate.env; set +a
cd /srv/executive-suite/current
exec runuser -u es-build --preserve-environment -- env HOME=/srv/executive-suite/build node scripts/two-step-off.mjs "$1"
