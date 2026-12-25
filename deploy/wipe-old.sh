#!/usr/bin/env bash
# Removes the OLD Executive Suite from this server, and nothing else.
#   sudo bash deploy/wipe-old.sh                     LISTS what is found and what would go. Changes nothing.
#   sudo bash deploy/wipe-old.sh --yes-delete        deletes it (only after the owner's yes)
#   add --keep-cert                                  keeps the Let's Encrypt certificate (see docs/DEPLOY.md)
#
# What goes: the old app's systemd services and timers, its nginx site, its certificate, its
# database (executive_suite) and roles (es_owner, es_app, es_backup), its PostgreSQL settings file,
# its folders (/srv, /var/lib, /var/backups, /etc executive-suite), the release command, its cron
# file and the user "es". There is NO backup: the data is gone for good.
# What stays: SSH and its settings, the firewall, whatever listens on port 7860 and its files,
# other nginx sites, PostgreSQL and Node themselves (the new app uses them), fail2ban, swap,
# /var/www/letsencrypt, other databases, other users.
set -uo pipefail

DELETE=0 KEEP_CERT=0
for a in "$@"; do
  case "$a" in
    --yes-delete) DELETE=1 ;;
    --keep-cert) KEEP_CERT=1 ;;
    *) echo "unknown option: $a" >&2; exit 2 ;;
  esac
done
die() { printf 'STOPPED: %s\n' "$*" >&2; exit 1; }
[[ $EUID -eq 0 ]] || die "run this with sudo"

# Exactly these. Nothing is found by guessing at a name pattern except the unit files below.
OLD_PATHS=(/srv/executive-suite /var/lib/executive-suite /var/backups/executive-suite /etc/executive-suite
           /usr/local/sbin/executive-suite-release /etc/systemd/journald.conf.d/executive-suite.conf
           /etc/postgresql/18/main/conf.d/executive-suite.conf)
OLD_DB=executive_suite
OLD_ROLES=(es_app es_backup es_owner)       # es_owner last: it owns the database
SITE_A=/etc/nginx/sites-available/executive-suite.conf
SITE_E=/etc/nginx/sites-enabled/executive-suite.conf

# Never wipe the new edition by mistake.
[[ ! -e /etc/executive-suite/.mp-edition ]] || die "the NEW edition is set up here (marker /etc/executive-suite/.mp-edition). Nothing to wipe."
[[ ! -e /etc/executive-suite-backup ]] || die "/etc/executive-suite-backup exists: that belongs to the new edition. Look by hand first."

shopt -s nullglob
UNITS=(/etc/systemd/system/executive-suite-*)
CRON=(/etc/cron.d/executive-suite*)
DOMAIN=""
[[ -f "$SITE_A" ]] && DOMAIN="$(awk '/^[[:space:]]*server_name/ {gsub(";",""); print $2; exit}' "$SITE_A")"
HAVE_DB=""; HAVE_ROLES=()
if command -v psql >/dev/null && systemctl is-active -q postgresql; then
  psql_pg() { runuser -u postgres -- psql -X -At -v ON_ERROR_STOP=1 "$@"; }
  HAVE_DB="$(psql_pg -c "SELECT 1 FROM pg_database WHERE datname = '$OLD_DB'" 2>/dev/null)"
  for r in "${OLD_ROLES[@]}"; do [[ -n "$(psql_pg -c "SELECT 1 FROM pg_roles WHERE rolname = '$r'" 2>/dev/null)" ]] && HAVE_ROLES+=("$r"); done
fi
ES_USER=""
if id es >/dev/null 2>&1; then
  [[ "$(getent passwd es | cut -d: -f6)" == /srv/executive-suite ]] && ES_USER=es || echo "NOTE: a user 'es' exists but its home is not /srv/executive-suite: it is NOT touched."
fi

echo "== Found (old Executive Suite)"
for p in "${OLD_PATHS[@]}"; do [[ -e "$p" ]] && echo "  path        $p"; done
for u in "${UNITS[@]}"; do echo "  systemd     $u"; done
for c in "${CRON[@]}"; do echo "  cron file   $c"; done
[[ -e "$SITE_A" || -e "$SITE_E" ]] && echo "  nginx site  $SITE_A  (domain: ${DOMAIN:-unknown})"
[[ -n "$DOMAIN" && -d "/etc/letsencrypt/live/$DOMAIN" ]] && echo "  certificate $DOMAIN$([[ $KEEP_CERT == 1 ]] && echo '  (kept: --keep-cert)')"
[[ -n "$HAVE_DB" ]] && echo "  database    $OLD_DB"
for r in "${HAVE_ROLES[@]}"; do echo "  db role     $r"; done
[[ -n "$ES_USER" ]] && echo "  user        es"
echo "== Only mentioned, never changed"
crontab -l 2>/dev/null | grep -i executive-suite | sed 's/^/  root crontab line (remove by hand): /'
grep -l -i executive-suite /var/spool/cron/crontabs/* 2>/dev/null </dev/null | sed 's/^/  crontab file (remove the line by hand): /'
[[ -e /etc/ssh/sshd_config.d/10-executive-suite.conf ]] && echo "  /etc/ssh/sshd_config.d/10-executive-suite.conf exists: SSH is NOT touched; look at it by hand (it may switch password login off)."
[[ -e /etc/fail2ban/jail.d/executive-suite.conf ]] && echo "  /etc/fail2ban/jail.d/executive-suite.conf stays (it guards SSH)."
echo "== Must still be there afterwards"
ss -ltnp 2>/dev/null | awk 'NR==1 || /:(22|7860) /' | sed 's/^/  /'
# The service on 7860 must not live inside the old app's folders.
# Looked up by process, because ss shows only a short program name.
if ss -ltn 2>/dev/null | grep -q ':7860 '; then
  PIDS="$(ss -ltnp 2>/dev/null | awk '/:7860 /' | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u)"
  [[ -n "$PIDS" ]] || die "cannot tell which program listens on port 7860. Look by hand; nothing was changed."
  for pid in $PIDS; do
    [[ -d "/proc/$pid" ]] || die "the program on port 7860 just changed. Run this again; nothing was changed."
    [[ "$(stat -c %U "/proc/$pid")" != es ]] || die "the service on port 7860 runs as the user es. Look by hand; nothing was changed."
    if { readlink "/proc/$pid/cwd" "/proc/$pid/exe"; tr '\0' ' ' < "/proc/$pid/cmdline"; cat "/proc/$pid/cgroup"; } 2>/dev/null | grep -q 'executive-suite'; then
      die "the service on port 7860 belongs to the old app's folders or services. Look by hand; nothing was changed."
    fi
    echo "  port 7860 is process $pid, user $(stat -c %U "/proc/$pid"), folder $(readlink "/proc/$pid/cwd")"
  done
fi
for u in "${UNITS[@]}"; do
  grep -qs '7860' "$u" && die "$u mentions port 7860. Look by hand; nothing was changed."
done

if [[ $DELETE -ne 1 ]]; then
  echo; echo "Nothing was changed. To delete exactly the list above: sudo bash deploy/wipe-old.sh --yes-delete"
  exit 0
fi

echo; echo "== Deleting"
step() { printf '  %s\n' "$*"; }

# 1. services and timers
for u in "${UNITS[@]}"; do
  n="$(basename "$u")"
  case "$n" in *.service|*.timer) systemctl disable --now "$n" >/dev/null 2>&1 ;; esac
done
# Template instances, if any are running.
systemctl list-units --all --no-legend 'executive-suite-*' 2>/dev/null | awk '{print $1}' | xargs -r systemctl stop >/dev/null 2>&1
for u in "${UNITS[@]}"; do rm -f -- "$u"; done
systemctl daemon-reload; systemctl reset-failed >/dev/null 2>&1
step "services and timers removed"

# 2. cron files
for c in "${CRON[@]}"; do rm -f -- "$c"; done

# 3. nginx site (only if nginx still loads afterwards)
if [[ -e "$SITE_A" || -e "$SITE_E" ]]; then
  rm -f -- "$SITE_E" "$SITE_A"
  if nginx -t >/dev/null 2>&1; then systemctl reload nginx && step "nginx site removed"; else step "nginx site removed, but 'nginx -t' fails: look at it by hand (not reloaded)"; fi
fi

# 4. certificate
if [[ -n "$DOMAIN" && $KEEP_CERT -eq 0 ]] && grep -rqsF "/etc/letsencrypt/live/$DOMAIN/" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/; then
  KEEP_CERT=1; step "certificate $DOMAIN kept: another nginx site uses it"
fi
if [[ -n "$DOMAIN" && $KEEP_CERT -eq 0 && -d "/etc/letsencrypt/live/$DOMAIN" ]]; then
  certbot delete --cert-name "$DOMAIN" -n >/dev/null 2>&1 && step "certificate $DOMAIN removed" || step "certbot could not remove $DOMAIN: look by hand"
fi

# 5. database and roles (no CASCADE: a role that owns something elsewhere stays and is reported)
if [[ -n "$HAVE_DB" ]]; then
  psql_pg -c "DROP DATABASE IF EXISTS $OLD_DB WITH (FORCE)" >/dev/null && step "database $OLD_DB dropped" || step "database not dropped: look by hand"
fi
for r in "${HAVE_ROLES[@]}"; do
  psql_pg -c "DROP ROLE IF EXISTS $r" >/dev/null 2>&1 && step "role $r dropped" || step "role $r kept (it still owns or may use something): look by hand"
done
if [[ -e /etc/postgresql/18/main/conf.d/executive-suite.conf ]]; then
  rm -f -- /etc/postgresql/18/main/conf.d/executive-suite.conf
  # archive_mode needs a restart to switch off.
  systemctl restart postgresql && step "old PostgreSQL settings removed, PostgreSQL restarted"
fi

# 6. files
for p in /srv/executive-suite /var/lib/executive-suite /var/backups/executive-suite /etc/executive-suite \
         /usr/local/sbin/executive-suite-release /etc/systemd/journald.conf.d/executive-suite.conf; do
  [[ -e "$p" ]] && rm -rf -- "$p" && step "removed $p"
done

# 7. the user (after its files and processes are gone)
if [[ -n "$ES_USER" ]]; then
  pkill -u es >/dev/null 2>&1; sleep 1
  userdel es >/dev/null 2>&1 && step "user es removed" || step "user es kept: look by hand"
  getent group es >/dev/null && groupdel es >/dev/null 2>&1
fi

echo; echo "== Now"
ss -ltnp 2>/dev/null | awk 'NR==1 || /:(22|7860) /' | sed 's/^/  /'
systemctl is-active ssh sshd 2>/dev/null | sed 's/^/  ssh: /'
echo "Done. Next: deploy/setup-server.sh"
