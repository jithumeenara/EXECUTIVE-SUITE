# Putting Executive Suite on a server

For the person who sets up and looks after the server. Everything below is in the repository: `deploy/` (server files) and `scripts/backup/` (backups).

**Tried so far (17 December 2026):** the backup, the restore drill, the off-site copy (against a stand-in store) and going back to an earlier minute, on Windows with PostgreSQL 18. **On a real server (17 December 2026):** `deploy/setup-server.sh` and `deploy/release.sh` on a test VPS (Ubuntu 26.04, 1 vCPU, 2 GB RAM with 2 GB swap): HTTPS from Let's Encrypt, the build, the database, the services, the first backups and the restore drill all worked. That first run found two faults in `release.sh`, both fixed: the very first release took a missing `current` for an old version and stopped at its backup, and the clean-up of old versions stopped the script when there was nothing to remove (so step 9, the backups, did not run). **Going back to an earlier minute on the server (18 December 2026):** `restore-to` stopped at the chosen minute and the copy opened on its own port. It first found that a base backup on Ubuntu has no settings files (they are in `/etc/postgresql`), so the copy did not start; `restore-to` now writes small ones (local socket only, `scripts/backup/server-files.mjs`). Every release also refuses a build whose browser files name the hidden role (`scripts/check-browser-words.mjs`). **Not tried yet:** a real Cloudflare R2 bucket. Do the first run on an empty server, before any real data.

## What you need

| What | Notes |
| --- | --- |
| A VPS in India, 2 vCPU, 4 GB RAM, 80 GB disk | Ubuntu 26.04 or 24.04, nothing else installed on it |
| A domain name | an **A record** (for example `suite.example.org`) pointing to the server's address |
| Your SSH key on the server | add it when you create the server; sign-in with a password is then switched off |
| A password manager | two keys have to be kept away from the server |

## First set-up

```bash
ssh root@<server address>
apt-get update && apt-get install -y git
git clone https://github.com/jithumeenara/EXECUTIVE-SUITE.git /root/executive-suite
bash /root/executive-suite/deploy/setup-server.sh suite.example.org you@example.org
```

The email is passed to Let's Encrypt only; give `-` for none (it has sent no expiry emails since June 2025). A test server whose owner signs in with a password keeps that with `KEEP_SSH_PASSWORDS=1 bash …/setup-server.sh …`; fail2ban and the firewall then guard it. Before the firewall is switched on, add your own address so that many SSH commands in a row are not slowed down by `ufw limit`: `ufw allow from <your address> to any port 22 proto tcp`, and any port another app on the server needs (`ufw allow 7860/tcp`).

If the repository is private, make a read-only **deploy key** for the user `es` first (GitHub → repository → Settings → Deploy keys) and give its SSH address as the third argument.

The script can be run again: it repairs what is missing and changes no password, key or data.

Then, at once:

1. Copy `BACKUP_KEY` and `SETTINGS_ENCRYPTION_KEY` into the password manager (the script says how). Without the first no backup opens; without the second the stored phone numbers, the bot token and the API keys cannot be read.
2. **The first account:** see below.
3. Open *System configuration → Server health* in the app. Every line should be green.

### The first account

```bash
cd /srv/executive-suite/current
sudo -u es bash -c 'set -a; . /etc/executive-suite/app.env; set +a; npm run first-admin -- "Full name" name@example.org'
```

It works only while there is no Global Administrator. The password is shown once; change it after signing in and turn on two-step verification. Everybody else is invited in the app (*Settings → Users*).

### Telegram

Save the bot token in *System configuration → Telegram*, then let Telegram call the server:

```bash
cd /srv/executive-suite/current
sudo -u es bash -c 'set -a; . /etc/executive-suite/app.env; set +a; npm run telegram:webhook -- set https://suite.example.org'
```

**Run this again after any release that says so.** Live location needs it: without it new positions, and "stopped sharing", do not arrive.

## A new version

```bash
sudo executive-suite-release            # the newest main
sudo executive-suite-release v1.4.0     # a tag, branch or commit
sudo executive-suite-release --back     # the version before
```

It builds beside the running version, makes a backup, changes the database, switches over and checks that the app answers. If it does not, the old version comes back by itself. Database changes only ever add, so the old version keeps working with them.

## What runs

| Service | What |
| --- | --- |
| `executive-suite-web` | the app, on this computer only (port 3000), behind Nginx |
| `executive-suite-worker` | reminders, alerts, Telegram |
| `executive-suite-backup-night.timer` | every night at 02:00 IST |
| `executive-suite-backup-base.timer` | Sundays at 03:00 IST: the start of "point in time" |
| `executive-suite-backup-changes.timer` | every 5 minutes: the changes since |
| `executive-suite-backup-drill.timer` | the 1st of every month: a real restore, in a database server of its own |

systemd runs them (the first plan said PM2): it is part of Ubuntu, starts them after a restart of the server, and closes them off from the rest of the computer. Only **one** web process may run: some limits are counted in its memory.

```bash
systemctl status executive-suite-web executive-suite-worker
journalctl -u executive-suite-web -n 100
systemctl list-timers 'executive-suite*'
```

## Backups

- Encrypted on the server with AES-256-GCM before anything is written or sent. The key is in `/etc/executive-suite/backup.env`.
- Every night: the database and the uploaded files. Kept: 7 days, 4 weeks, 6 months.
- Every 5 minutes: the changes since the last weekly base, so the database can go back to a chosen minute of at least the last 7 days.
- The app tells the Global Administrator once a day when a backup is late or failed, the restore drill is too old, the certificate ends within 14 days, or the disk is nearly full.

**A copy in another place.** Until this is set, a lost server means lost backups. Cloudflare R2 is free up to 10 GB: make a bucket and an API token that may only read and write *that bucket*, fill in the four `BACKUP_S3_…` lines in `/etc/executive-suite/backup.env`, and run `sudo systemctl start executive-suite-backup@night`. Add a bucket lock of 14 days in Cloudflare, so that not even somebody on the server can delete the newest copies.

### In an emergency

All commands run as root in `/srv/executive-suite/current`. Load the settings first:

```bash
set -a; . /etc/executive-suite/backup.env; set +a
```

Nothing here writes to the real database. You get new files or a new database beside it, look at it, and only then decide.

**Something was deleted by mistake.** The database as it was at a minute (Indian time):

```bash
node scripts/backup/backup.mjs changes
node scripts/backup/backup.mjs restore-to /var/lib/postgresql/rescue "2026-12-17 14:30"
sudo -u postgres /usr/lib/postgresql/18/bin/pg_ctl -D /var/lib/postgresql/rescue -o "-p 5499" -w start
sudo -u postgres psql -p 5499 executive_suite      # look, and copy back only what is missing
```

**The server is gone.** On a new server, after `setup-server.sh`:

1. Put your own `BACKUP_KEY`, the `BACKUP_S3_…` lines and `SETTINGS_ENCRYPTION_KEY` back into `/etc/executive-suite/`.
2. `node scripts/backup/backup.mjs fetch`, then `node scripts/backup/backup.mjs restore /root/restored`.
3. Load it into a **new** database and point the app to it:

```bash
sudo -u postgres createdb -O es_owner executive_suite_2
PGPASSWORD=<owner password from migrate.env> pg_restore -h localhost -U es_owner --no-owner -d executive_suite_2 /root/restored/database.dump
cp -a /root/restored/uploads/. /var/lib/executive-suite/uploads/ && chown -R es:es /var/lib/executive-suite/uploads
```

4. Run `deploy/roles.sql` on `executive_suite_2`, give the app its rights on the tables that came with the dump, and change the database name in `app.env`, `migrate.env` and `backup.env`:

```bash
sudo -u postgres psql -d executive_suite_2 -c "GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO es_app; GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO es_app; REVOKE UPDATE, DELETE, TRUNCATE ON audit_logs FROM es_app"
systemctl restart executive-suite-web executive-suite-worker
```

**An account was taken over.** Block it in *Settings → Users* (its sessions end at once), change the bot token and API keys in *System configuration*, and read the audit log.

## Still by hand

- An outside check that the site answers: for example UptimeRobot (free) on `https://<site>/api/health` every 5 minutes. The app cannot tell anybody that the whole server is down.
- Restart the server about once a month for kernel updates (`/var/run/reboot-required` says when).
- Google Cloud: restrict the two map keys and set the daily quotas (*System configuration → Maps* lists the steps).
