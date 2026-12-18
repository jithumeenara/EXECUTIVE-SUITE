#!/usr/bin/env bash
# Prepares a new Ubuntu server (26.04 or 24.04) for Executive Suite. Run once as root, from a copy of
# this folder on the server; running it again repairs what is missing and changes no password, no key
# and no data.
#
#   sudo bash deploy/setup-server.sh suite.example.org admin@example.org
#   sudo bash deploy/setup-server.sh suite.example.org -        (no email: Let's Encrypt has sent
#                                                                no expiry emails since June 2025)
#
# It sets up: security updates by themselves, SSH with keys only, a firewall (22, 80, 443), fail2ban,
# Node 26, PostgreSQL 18 (this computer only), Nginx with HTTPS, the app's own user and folders, its
# settings in /etc/executive-suite, the services, and the encrypted backups.
set -euo pipefail

DOMAIN="${1:-}"
EMAIL="${2:-}"
REPO="${3:-https://github.com/jithumeenara/EXECUTIVE-SUITE.git}"
HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf 'STOPPED: %s\n' "$*" >&2; exit 1; }

[[ $EUID -eq 0 ]] || die "run this with sudo"
[[ "$DOMAIN" =~ ^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$ ]] || die "give the web address, for example: suite.example.org"
[[ "$EMAIL" == - || "$EMAIL" == *@*.* ]] || die "give an email address for the certificate, or - for none"
. /etc/os-release
[[ "$ID" == ubuntu && ( "$VERSION_ID" == 26.04 || "$VERSION_ID" == 24.04 ) ]] || die "this is for Ubuntu 26.04 or 24.04, not $PRETTY_NAME"

say "1/9 Packages and security updates"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq ca-certificates curl gnupg git ufw fail2ban unattended-upgrades nginx certbot openssl
install -d -m 755 /etc/apt/keyrings
[[ -s /etc/apt/keyrings/nodesource.gpg ]] || curl -fsSL https://deb.nodesource.com/gpgkey/nodesource.gpg.key | gpg --dearmor -o /etc/apt/keyrings/nodesource.gpg
echo "deb [signed-by=/etc/apt/keyrings/nodesource.gpg] https://deb.nodesource.com/node_26.x nodistro main" > /etc/apt/sources.list.d/nodesource.list
[[ -s /etc/apt/keyrings/pgdg.asc ]] || curl -fsSLo /etc/apt/keyrings/pgdg.asc https://www.postgresql.org/media/keys/ACCC4CF8.asc
echo "deb [signed-by=/etc/apt/keyrings/pgdg.asc] https://apt.postgresql.org/pub/repos/apt ${VERSION_CODENAME}-pgdg main" > /etc/apt/sources.list.d/pgdg.list
apt-get update -qq
apt-get install -y -qq nodejs postgresql-18
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'APT'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT
timedatectl set-timezone Etc/UTC
# A small server runs out of memory while the app is being built.
if [[ -z "$(swapon --show)" && ! -e /swapfile ]]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap -q /swapfile && swapon /swapfile && echo "/swapfile none swap sw 0 0" >> /etc/fstab
fi

say "2/9 SSH, firewall, fail2ban"
# Passwords are switched off only when a key is in place: nobody locks themselves out.
# KEEP_SSH_PASSWORDS=1 (a test server whose owner signs in with a password) leaves SSH as it is.
if [[ "${KEEP_SSH_PASSWORDS:-}" == 1 ]]; then
  echo "NOTE: SSH is left as it is (KEEP_SSH_PASSWORDS=1); fail2ban and the firewall guard it."
elif grep -qsE '^(ssh|ecdsa|sk-)' /root/.ssh/authorized_keys /home/*/.ssh/authorized_keys; then
  cat > /etc/ssh/sshd_config.d/10-executive-suite.conf <<'SSH'
PasswordAuthentication no
KbdInteractiveAuthentication no
PermitRootLogin prohibit-password
X11Forwarding no
MaxAuthTries 4
SSH
  sshd -t && systemctl reload ssh
else
  echo "NOTE: no SSH key found, so signing in with a password stays on. Add a key and run this again."
fi
cat > /etc/fail2ban/jail.d/executive-suite.conf <<'F2B'
[sshd]
enabled = true
maxretry = 5
bantime = 1h
F2B
systemctl enable --now fail2ban >/dev/null && systemctl restart fail2ban
ufw allow OpenSSH >/dev/null && ufw limit OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null && ufw allow 443/tcp >/dev/null
ufw default deny incoming >/dev/null && ufw --force enable >/dev/null

say "3/9 The app's user and folders"
id es >/dev/null 2>&1 || useradd --system --home-dir /srv/executive-suite --shell /usr/sbin/nologin es
install -d -o es -g es -m 755 /srv/executive-suite /srv/executive-suite/releases
install -d -m 755 /var/lib/executive-suite /var/lib/executive-suite/status
install -d -o es -g es -m 700 /var/lib/executive-suite/uploads
install -d -o postgres -g postgres -m 700 /var/lib/executive-suite/wal
install -d -m 700 /var/backups/executive-suite
install -d -m 750 -g es /etc/executive-suite

say "4/9 Database"
PG=/etc/postgresql/18/main
cat > "$PG/conf.d/executive-suite.conf" <<'PGC'
# Executive Suite: only this computer may connect; every change is kept for "point in time".
listen_addresses = 'localhost'
timezone = 'UTC'
log_timezone = 'UTC'
archive_mode = on
archive_timeout = 300
archive_command = 'test ! -f /var/lib/executive-suite/wal/%f && cp %p /var/lib/executive-suite/wal/%f.part && mv /var/lib/executive-suite/wal/%f.part /var/lib/executive-suite/wal/%f'
PGC
systemctl restart postgresql@18-main
new() { openssl rand -base64 33 | tr -d '/+=\n'; }
sql() { runuser -u postgres -- psql -X -q -v ON_ERROR_STOP=1 "$@"; }
if [[ ! -e /etc/executive-suite/app.env ]]; then
  OWNER="$(new)" APP="$(new)" BACKUP="$(new)"
  [[ -n "$(sql -Atc "SELECT 1 FROM pg_roles WHERE rolname = 'es_owner'")" ]] || sql -c "CREATE ROLE es_owner LOGIN"
  sql -c "ALTER ROLE es_owner PASSWORD '$OWNER'"
  [[ -n "$(sql -Atc "SELECT 1 FROM pg_database WHERE datname = 'executive_suite'")" ]] || sql -c "CREATE DATABASE executive_suite OWNER es_owner"
  sql -d executive_suite -v app_password="'$APP'" -v backup_password="'$BACKUP'" < "$HERE/roles.sql"
  umask 027
  cat > /etc/executive-suite/migrate.env <<ENV
DATABASE_MIGRATE_URL=postgresql://es_owner:$OWNER@localhost:5432/executive_suite
ENV
  cat > /etc/executive-suite/backup.env <<ENV
# BACKUP_KEY opens every backup. Keep a copy of this line AWAY from the server (a password manager):
# without it a backup is of no use to anybody, also not to you.
BACKUP_KEY=$(openssl rand -base64 32)
BACKUP_DATABASE_URL=postgresql://es_backup:$BACKUP@localhost:5432/executive_suite
BACKUP_DIR=/var/backups/executive-suite
BACKUP_WAL_IN=/var/lib/executive-suite/wal
BACKUP_STATUS_FILE=/var/lib/executive-suite/status/backup.json
BACKUP_PG_USER=postgres
UPLOAD_DIR=/var/lib/executive-suite/uploads
# A copy in another place (Cloudflare R2: 10 GB free). Fill in all four, or none:
#BACKUP_S3_ENDPOINT=https://<account id>.r2.cloudflarestorage.com
#BACKUP_S3_BUCKET=executive-suite-backups
#BACKUP_S3_KEY_ID=
#BACKUP_S3_SECRET=
ENV
  # Written last: it says that the steps above are done.
  cat > /etc/executive-suite/app.env <<ENV
DATABASE_URL=postgresql://es_app:$APP@localhost:5432/executive_suite
BETTER_AUTH_URL=https://$DOMAIN
BETTER_AUTH_SECRET=$(openssl rand -base64 33)
# Opens the phone numbers, licences, bot token and API keys kept in the database. Keep a copy of this
# line away from the server too: a restored database cannot be read without it.
SETTINGS_ENCRYPTION_KEY=$(openssl rand -base64 32 | tr '+/' '-_' | tr -d '=')
APP_TIMEZONE=Asia/Kolkata
UPLOAD_DIR=/var/lib/executive-suite/uploads
BACKUP_STATUS_FILE=/var/lib/executive-suite/status/backup.json
NEXT_TELEMETRY_DISABLED=1
ENV
  umask 022
fi
chmod 600 /etc/executive-suite/migrate.env /etc/executive-suite/backup.env
chown root:es /etc/executive-suite/app.env && chmod 640 /etc/executive-suite/app.env

say "5/9 The code"
[[ -d /srv/executive-suite/repo ]] || runuser -u es -- git clone -q --bare "$REPO" /srv/executive-suite/repo
install -m 755 "$HERE/release.sh" /usr/local/sbin/executive-suite-release

say "6/9 HTTPS"
install -d -m 755 /var/www/letsencrypt
rm -f /etc/nginx/sites-enabled/default
SITE=/etc/nginx/sites-available/executive-suite.conf
if [[ ! -e "/etc/letsencrypt/live/$DOMAIN/fullchain.pem" ]]; then
  printf 'server {\n  listen 80;\n  listen [::]:80;\n  server_name %s;\n  location /.well-known/acme-challenge/ { root /var/www/letsencrypt; }\n  location / { return 503; }\n}\n' "$DOMAIN" > "$SITE"
  ln -sf "$SITE" /etc/nginx/sites-enabled/executive-suite.conf
  nginx -t -q && systemctl reload nginx
  if [[ "$EMAIL" == - ]]; then WHO=(--register-unsafely-without-email); else WHO=(-m "$EMAIL"); fi
  certbot certonly --webroot -w /var/www/letsencrypt -d "$DOMAIN" "${WHO[@]}" --agree-tos --no-eff-email -n \
    --deploy-hook "systemctl reload nginx" || die "no certificate. Does $DOMAIN point to this server's address? Set the DNS A record, wait some minutes, and run this again."
fi
sed "s/__DOMAIN__/$DOMAIN/g" "$HERE/nginx.conf" > "$SITE"
ln -sf "$SITE" /etc/nginx/sites-enabled/executive-suite.conf
nginx -t -q && systemctl reload nginx

say "7/9 Services"
install -m 644 "$HERE"/systemd/* /etc/systemd/system/
systemctl daemon-reload
systemctl enable -q executive-suite-web executive-suite-worker
# Logs of the app: two weeks, at most 500 MB.
install -d /etc/systemd/journald.conf.d
printf '[Journal]\nSystemMaxUse=500M\nMaxRetentionSec=14day\n' > /etc/systemd/journald.conf.d/executive-suite.conf
systemctl restart systemd-journald

say "8/9 The app itself"
/usr/local/sbin/executive-suite-release "${4:-main}"

say "9/9 Backups"
systemctl enable -q --now executive-suite-backup-night.timer executive-suite-backup-base.timer executive-suite-backup-changes.timer executive-suite-backup-drill.timer
systemctl start executive-suite-backup@night.service executive-suite-backup@base.service
systemctl start executive-suite-backup@drill.service

cat <<DONE

Ready: https://$DOMAIN

Now, by hand:
 1. Copy these two lines into a password manager, away from this server:
      sudo grep BACKUP_KEY /etc/executive-suite/backup.env
      sudo grep SETTINGS_ENCRYPTION_KEY /etc/executive-suite/app.env
 2. The first Global Administrator:   see docs/DEPLOYMENT.md, "The first account"
 3. A copy of the backups elsewhere:  fill in BACKUP_S3_… in /etc/executive-suite/backup.env
 4. Telegram, after the bot token is saved in System configuration:
      see docs/DEPLOYMENT.md, "Telegram"
DONE
