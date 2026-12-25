#!/usr/bin/env bash
# Prepares an Ubuntu server for Executive Suite (MP / MLA edition). Run as root from a copy of
# this deploy/ folder on the server. Running it again repairs what is missing; it changes no password,
# no key and no data.
#
#   sudo bash deploy/setup-server.sh <domain> <email|-> [repo-url|-] [branch-or-tag]
#   sudo bash deploy/setup-server.sh es.example.org - https://github.com/OWNER/REPO.git mp-mla
#
#   email   Let's Encrypt expiry mails; "-" for none.
#   repo-url  where the code is fetched from; "-" = no repository: put the code on with
#             `executive-suite-release --tar FILE` afterwards.
#
# What it does NOT touch (this server also runs something else): SSH settings (password login stays),
# the firewall defaults (it only adds 80 and 443 when the firewall is already on), port 7860, the
# default nginx site, the system time zone, unattended-upgrades. fail2ban only with WITH_FAIL2BAN=1.
set -euo pipefail

DOMAIN="${1:-}"
EMAIL="${2:-}"
REPO="${3:--}"
REF="${4:-mp-mla}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PORT=3002
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf 'STOPPED: %s\n' "$*" >&2; exit 1; }
new() { openssl rand -base64 33 | tr -d '/+=\n'; }

[[ $EUID -eq 0 ]] || die "run this with sudo"
[[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || die "give the web address, for example: es.example.org"
[[ "$EMAIL" == - || "$EMAIL" == *@*.* ]] || die "give an email address for the certificate, or - for none"
[[ "$REF" =~ ^[A-Za-z0-9._/-]+$ && "$REF" != -* ]] || die "that is not a branch or tag"
. /etc/os-release
[[ "$ID" == ubuntu && ( "$VERSION_ID" == 26.04 || "$VERSION_ID" == 24.04 || "$VERSION_ID" == 22.04 ) ]] || die "this is for Ubuntu 22.04, 24.04 or 26.04, not $PRETTY_NAME"
for f in release.sh backup.sh first-admin.sh two-step-off.sh roles.sql nginx.conf; do [[ -f "$HERE/$f" ]] || die "$HERE/$f is missing"; done

say "0/9 Checks (nothing is changed yet)"
MARK=/etc/executive-suite/.mp-edition
if [[ ! -e $MARK ]]; then
  # A first run must find a clean server: the old app is removed first by deploy/wipe-old.sh.
  for p in /etc/executive-suite /srv/executive-suite /var/lib/executive-suite /etc/systemd/system/executive-suite-web.service; do
    [[ ! -e "$p" ]] || die "$p exists: that is the OLD app. Run deploy/wipe-old.sh first (it lists, then deletes only with --yes-delete)."
  done
  if command -v psql >/dev/null && systemctl is-active -q postgresql 2>/dev/null; then
    [[ -z "$(runuser -u postgres -- psql -X -At -c "SELECT 1 FROM pg_database WHERE datname = 'executive_suite'" 2>/dev/null)" ]] \
      || die "the OLD database executive_suite exists. Run deploy/wipe-old.sh first."
  fi
fi
# The port must be free, or be ours already.
if ss -ltn "sport = :$PORT" 2>/dev/null | grep -q LISTEN && ! systemctl is-active -q executive-suite-web; then
  die "something else already listens on 127.0.0.1:$PORT"
fi
ss -ltn "sport = :80" 2>/dev/null | grep -q LISTEN && ! pgrep -x nginx >/dev/null && die "port 80 is used by something that is not nginx"

say "1/9 Packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg git openssl nginx certbot ufw
# Node: any version 22 or newer (package.json engines) is kept as it is; else Node 22 LTS.
NODE_MAJOR="$(node -p 'process.versions.node.split(".")[0]' 2>/dev/null || echo 0)"
if (( NODE_MAJOR < 22 )); then
  install -d -m 755 /etc/apt/keyrings
  [[ -s /etc/apt/keyrings/nodesource.gpg ]] || curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
  echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_22.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
  apt-get update -qq && apt-get install -y -qq nodejs
fi
[[ "$(command -v node)" == /usr/bin/node ]] || die "node is at $(command -v node), but the services use /usr/bin/node. Fix the ExecStart lines or install Node from the package."
# PostgreSQL 18 (never another version for this app).
if ! dpkg -s postgresql-18 >/dev/null 2>&1; then
  install -d -m 755 /etc/apt/keyrings
  [[ -s /etc/apt/keyrings/pgdg.asc ]] || curl -fsSLo /etc/apt/keyrings/pgdg.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
  echo "deb [signed-by=/etc/apt/keyrings/pgdg.asc] https://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" > /etc/apt/sources.list.d/pgdg.list
  apt-get update -qq && apt-get install -y -qq postgresql-18
fi
systemctl enable --now postgresql >/dev/null 2>&1 || true
PGPORT="$(pg_lsclusters -h | awk '$1 == 18 && $2 == "main" {print $3}')"
[[ -n "$PGPORT" ]] || die "no PostgreSQL 18 cluster 'main' (see: pg_lsclusters)"
pg_lsclusters -h | awk '$1 == 18 && $2 == "main" && $4 == "online" {f=1} END {exit !f}' || die "the PostgreSQL 18 cluster is not online (pg_lsclusters)"
# A build needs memory; a small server gets a swap file (only if it has none).
if [[ -z "$(swapon --show)" && ! -e /swapfile ]]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap -q /swapfile && swapon /swapfile && echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi

say "2/9 Firewall (adds only; SSH and other ports are left alone)"
if ufw status | grep -q "Status: active"; then
  ufw allow 80/tcp >/dev/null && ufw allow 443/tcp >/dev/null
  echo "ufw is on: 80 and 443 allowed."
else
  echo "ufw is off: left off. (If this machine is behind a cloud firewall, open 80 and 443 there.)"
fi
if [[ "${WITH_FAIL2BAN:-}" == 1 ]]; then
  apt-get install -y -qq fail2ban
  printf '[sshd]\nenabled = true\nmaxretry = 5\nbantime = 1h\n' > /etc/fail2ban/jail.d/executive-suite-mp.conf
  systemctl enable --now fail2ban >/dev/null && systemctl restart fail2ban
fi

say "3/9 The app's user and folders"
id es >/dev/null 2>&1 || useradd --system --home-dir /srv/executive-suite --shell /usr/sbin/nologin es
# The app runs as es. Fetching, building and the database owner's steps run as es-build, so that a
# hijacked app can neither change a version being built nor read the owner's password.
id es-build >/dev/null 2>&1 || useradd --system --gid es --home-dir /srv/executive-suite/build --shell /usr/sbin/nologin es-build
install -d -o root -g es -m 750 /srv/executive-suite
install -d -o es-build -g es -m 700 /srv/executive-suite/build
install -d -o root -g es -m 750 /srv/executive-suite/releases
install -d -m 755 /var/lib/executive-suite
install -d -o es -g es -m 700 /var/lib/executive-suite/uploads
install -d -o postgres -g postgres -m 700 /var/backups/executive-suite
install -d -o root -g es -m 750 /etc/executive-suite
install -d -o root -g postgres -m 750 /etc/executive-suite-backup
touch "$MARK"   # from here on this is the new edition

say "4/9 Database and settings"
sql() { runuser -u postgres -- psql -X -q -p "$PGPORT" -v ON_ERROR_STOP=1 "$@"; }
if [[ ! -e /etc/executive-suite/app.env ]]; then
  OWNER="$(new)" APP="$(new)"
  # The passwords go in through stdin, never on a command line.
  { printf "\\\\set owner_password '%s'\n\\\\set app_password '%s'\n" "$OWNER" "$APP"; cat "$HERE/roles.sql"; } | sql -d postgres
  umask 027
  cat > /etc/executive-suite/migrate.env <<ENV
DATABASE_MIGRATE_URL=postgresql://es_owner:$OWNER@localhost:$PGPORT/executive_suite_mp
ENV
  # Written last: its existence says that the steps above are done.
  cat > /etc/executive-suite/app.env <<ENV
DATABASE_URL=postgresql://es_app:$APP@localhost:$PGPORT/executive_suite_mp
BETTER_AUTH_URL=https://$DOMAIN
BETTER_AUTH_SECRET=$(openssl rand -base64 33 | tr -d '\n')
# Opens the phone numbers, bot token and API keys kept in the database. Keep a copy of this line away
# from the server: a restored database cannot be read without it.
SETTINGS_ENCRYPTION_KEY=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=\n')
UPLOAD_DIR=/var/lib/executive-suite/uploads
NEXT_TELEMETRY_DISABLED=1
# Optional (the Google key and the Telegram token are better set in System configuration):
#GOOGLE_MAPS_API_KEY=
#CLAMAV_HOST=127.0.0.1
#CLAMAV_PORT=3310
ENV
  umask 022
else
  # A repeat run: roles and database are checked, no password is changed.
  sql -d postgres < "$HERE/roles.sql"
fi
chown root:es /etc/executive-suite/app.env && chmod 640 /etc/executive-suite/app.env
chown root:root /etc/executive-suite/migrate.env && chmod 600 /etc/executive-suite/migrate.env
[[ -s /etc/executive-suite-backup/backup.key ]] || { ( umask 077; openssl rand -base64 32 > /etc/executive-suite-backup/backup.key ); }
chown root:postgres /etc/executive-suite-backup/backup.key && chmod 640 /etc/executive-suite-backup/backup.key
echo "$PGPORT" > /etc/executive-suite-backup/pgport

say "5/9 The code"
if [[ "$REPO" != - ]]; then
  [[ -d /srv/executive-suite/build/repo ]] || ( cd / && runuser -u es-build -- git clone -q --bare "$REPO" /srv/executive-suite/build/repo )
fi
install -m 755 "$HERE/release.sh" /usr/local/sbin/executive-suite-release
install -m 755 "$HERE/backup.sh" /usr/local/sbin/executive-suite-backup
install -m 755 "$HERE/first-admin.sh" /usr/local/sbin/executive-suite-first-admin
install -m 755 "$HERE/two-step-off.sh" /usr/local/sbin/executive-suite-two-step-off

say "6/9 HTTPS"
install -d -m 755 /var/www/letsencrypt
SITE=/etc/nginx/sites-available/executive-suite-mp.conf
if [[ ! -e "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]]; then
  # Port 80 only, to prove the name to Let's Encrypt.
  printf 'server {\n  listen 80;\n  listen [::]:80;\n  server_name %s;\n  location /.well-known/acme-challenge/ { root /var/www/letsencrypt; }\n  location / { return 503; }\n}\n' "$DOMAIN" > "$SITE"
  ln -sf "$SITE" /etc/nginx/sites-enabled/executive-suite-mp.conf
  nginx -t -q && systemctl reload nginx
  if [[ "$EMAIL" == - ]]; then WHO=(--register-unsafely-without-email); else WHO=(-m "$EMAIL"); fi
  certbot certonly --webroot -w /var/www/letsencrypt -d "$DOMAIN" "${WHO[@]}" --agree-tos --no-eff-email -n \
    --deploy-hook "systemctl reload nginx" || die "no certificate. Does $DOMAIN point to this server? Wait a few minutes and run this again."
fi
sed "s/__DOMAIN__/$DOMAIN/g" "$HERE/nginx.conf" > "$SITE"
ln -sf "$SITE" /etc/nginx/sites-enabled/executive-suite-mp.conf
# "http2 on" needs nginx 1.25.1; older ones take it on the listen line.
NGINX="$(nginx -v 2>&1 | sed 's#.*nginx/\([0-9.]*\).*#\1#')"
if [[ "$(printf '%s\n1.25.1\n' "$NGINX" | sort -V | head -n1)" != 1.25.1 ]]; then
  sed -i '/^ *http2 on;$/d; s/\(listen .*443 ssl\);/\1 http2;/' "$SITE"
fi
nginx -t -q || { rm -f /etc/nginx/sites-enabled/executive-suite-mp.conf; die "nginx does not accept the new site (nginx -t), so it was switched off again. The other sites were not touched."; }
systemctl reload nginx

say "7/9 Services"
install -m 644 "$HERE"/systemd/executive-suite-* /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q executive-suite-web executive-suite-worker

say "8/9 The app itself"
if [[ "$REPO" != - ]]; then
  /usr/local/sbin/executive-suite-release "$REF"
else
  echo "No repository given. Put the code on with:  sudo executive-suite-release --tar /path/to/executive-suite.tar.gz"
fi

say "9/9 Backups"
systemctl enable -q --now executive-suite-backup.timer
[[ -L /srv/executive-suite/current ]] && systemctl start executive-suite-backup.service

cat <<DONE

Ready: https://$DOMAIN   (the app answers once a version is on: step 8)

Now, by hand:
 1. Copy these two lines into a password manager, away from this server:
      sudo cat /etc/executive-suite-backup/backup.key
      sudo grep SETTINGS_ENCRYPTION_KEY /etc/executive-suite/app.env
 2. The first Global Admin:  sudo executive-suite-first-admin <user name> "<Full name>"
 3. Check:  systemctl status executive-suite-web executive-suite-worker ; ss -ltn | grep 7860
DONE
