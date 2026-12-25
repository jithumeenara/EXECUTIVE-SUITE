#!/usr/bin/env bash
# Read-only look at the server before anything is changed. It writes nothing, installs
# nothing, stops nothing. Run it, read the answer, and only then run wipe-old.sh / setup-server.sh.
#   sudo bash deploy/preflight.sh
set -uo pipefail
h() { printf '\n== %s\n' "$*"; }
h "System"
. /etc/os-release 2>/dev/null && echo "$PRETTY_NAME"
uname -m; free -m | sed -n 1,3p; df -h / | tail -1
command -v node >/dev/null && echo "node $(node -v)" || echo "node: none"
command -v psql >/dev/null && psql --version || echo "psql: none"
command -v nginx >/dev/null && nginx -v 2>&1 || echo "nginx: none"
command -v certbot >/dev/null && certbot --version 2>&1 || echo "certbot: none"
h "Who listens (the service on 7860 and SSH must still be there afterwards)"
ss -ltnp 2>/dev/null | awk 'NR==1 || /:(22|80|443|3000|3002|5432|5433|7860) /'
h "PostgreSQL clusters"
command -v pg_lsclusters >/dev/null && pg_lsclusters || echo "none"
h "Firewall"
command -v ufw >/dev/null && ufw status | head -12 || echo "ufw: none"
h "SSH settings that must stay as they are"
grep -hEi '^\s*(PasswordAuthentication|PermitRootLogin|Port)\b' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null
ls /etc/ssh/sshd_config.d/ 2>/dev/null
h "Nginx sites and any default_server"
ls -l /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null
grep -rn "default_server\|7860" /etc/nginx 2>/dev/null | head
h "Old Executive Suite traces (what wipe-old.sh would list)"
ls -d /srv/executive-suite /var/lib/executive-suite /var/backups/executive-suite /etc/executive-suite /etc/executive-suite-backup \
  /usr/local/sbin/executive-suite-* /etc/nginx/sites-*/executive-suite.conf /etc/cron.d/executive-suite* 2>/dev/null
ls /etc/systemd/system | grep -i executive-suite
[[ -e /etc/executive-suite/.mp-edition ]] && echo "MARKER: the new (mp) edition is already set up here"
id es 2>/dev/null
command -v certbot >/dev/null && certbot certificates 2>/dev/null | grep -E "Certificate Name|Domains|Expiry"
h "Everything else that runs on this machine (so nothing is mistaken for the old app)"
systemctl list-units --type=service --state=running --no-pager --no-legend | awk '{print $1}' | grep -v -E '^(systemd|dbus|getty|ssh|cron|rsyslog|polkit|multipathd|udisks|ModemManager|networkd|unattended|snapd|chrony|apparmor)' | head -40
crontab -l 2>/dev/null | head -20
echo; echo "Nothing was changed."
