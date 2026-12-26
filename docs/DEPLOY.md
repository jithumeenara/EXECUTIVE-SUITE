# Putting Executive Suite (MP / MLA edition) on the test server

First run on the test server on 25 Dec 2026. Do the steps in order, and stop at the first problem.
Run every command on the server, as a user who may use `sudo`. The files are in `deploy/`.

What stays as it is: password login for SSH, the other service on port 7860, the firewall's
defaults, other nginx sites. The scripts are written not to touch them.

## 0. Before anything

1. Look first (changes nothing): `sudo bash deploy/preflight.sh`. Read the answer. Check:
   Ubuntu 22.04, 24.04 or 26.04; the free disk and memory; who listens on 7860 and 22;
   whether `ufw` is on; whether nginx already has a `default_server`; which PostgreSQL clusters exist.
2. Check the web name (`es.example.org` below) points to this server. An `sslip.io` name always does.
3. Port 80 and 443 must be open to the internet (the cloud firewall too).
4. Put the code where the server can reach it: either push the branch `mp-mla` to the repository (and,
   if it is private, make a read-only deploy key for the user `es`), or make a file on your computer with
   `git archive --format=tar.gz -o executive-suite.tar.gz mp-mla` and copy it to the server.
5. Copy the `deploy/` folder to the server (for example `git clone` into your home folder).

## 1. Remove the old app (only after the owner's yes)

1. List: `sudo bash deploy/wipe-old.sh`. It shows every old service, folder, database, role, nginx
   site and certificate it found, and changes nothing. Check the list. Check the line "Must still be
   there afterwards" shows SSH (22) and the service on 7860.
2. Delete: `sudo bash deploy/wipe-old.sh --yes-delete`. There is no backup: the old data is gone.
   Add `--keep-cert` to keep the old certificate for the same name (Let's Encrypt allows only a few
   new certificates per name each week; a kept one is reused by step 2).
3. Look again: `ss -ltn | grep -E ':(22|7860) '` shows both still listening.

## 2. Set up the server

1. `sudo bash deploy/setup-server.sh es.example.org - https://github.com/OWNER/REPO.git mp-mla`
   - second word: your email for Let's Encrypt, or `-` for none.
   - the address: the repository, or `-` if you will use the tar file.
   - last word: the branch or tag.
2. It installs Node (only if missing or older than 22), PostgreSQL 18, nginx, certbot; makes the user
   `es`, the folders, the database `executive_suite_mp` with its two roles, the settings in
   `/etc/executive-suite`, the certificate, the two services and the nightly backup; then builds and
   starts the app (step 8 of the script). It stops on any failure; run it again after fixing.
3. With the tar file instead: give `-` as the address, then `sudo executive-suite-release --tar executive-suite.tar.gz`.
4. Keep two things away from the server, in a password manager (without them a restored copy is useless):
   - `sudo cat /etc/executive-suite-backup/backup.key`
   - `sudo grep SETTINGS_ENCRYPTION_KEY /etc/executive-suite/app.env`
5. Optional, for a server with password SSH open to the world: `WITH_FAIL2BAN=1 sudo -E bash deploy/setup-server.sh ...`
   (it can lock you out for an hour after 5 wrong tries).

## 3. The first Global Admin

There is no sign-up page. On the server:

`sudo executive-suite-first-admin <user name> "<Full name>"`

It asks for the password twice (not shown). The user name is 3 to 30 of a-z, 0-9, dot, underscore;
the password 10 to 128 characters. It refuses if a Global Admin already exists. Then sign in at
`https://es.example.org`, set the Telegram token and the Google key in System configuration
(they are stored encrypted), and make the other logins in the app. The script `scripts/first-admin.mjs`
must be in the repository first (a draft is in this folder).

If somebody loses their phone and their spare codes: `sudo executive-suite-two-step-off <user name>`
turns two-step sign-in off for that login and signs it out everywhere. The password stays the same.

## 4. Check that it works

1. Open the site in a browser: the padlock, the sign-in page, sign in.
2. `systemctl status executive-suite-web executive-suite-worker` both "active (running)".
3. In System configuration the worker shows Running within a minute.
4. Headers: `curl -sI https://es.example.org/login` shows one `strict-transport-security`, one
   `x-frame-options` and one `content-security-policy` (not two of each).
5. Upload a 5 MB file (works) and a 7 MB file (the message says it is too big, nginx answers 413 only above 6 MB).
6. `sudo systemctl start executive-suite-backup.service` and look at `/var/backups/executive-suite/`.
7. `ss -ltn | grep 7860` still listens; password SSH from another computer still works.

## 5. Every later version

`sudo executive-suite-release mp-mla` (or `--tar FILE`). It builds beside the running version, makes a
backup, runs the migrations, switches in one step and checks that the site and the worker answer; if not,
the old version is put back. `sudo executive-suite-release --back` returns to the version before.

Going back changes only the program. The database keeps its newer tables and columns; migrations must
only add (never rename or drop), or the older version may not run on them.

## Backups

Every night at 02:00 IST (and before each release): `/var/backups/executive-suite/es-<time>.dump.gpg`,
the database only, encrypted with `backup.key`. The newest 14 are kept. The uploads folder
(`/var/lib/executive-suite/uploads`) is not in it, and the copies are on the same machine: copy them
off the server yourself if the data starts to matter.

Test that one opens: `sudo gpg --batch --pinentry-mode loopback --passphrase-file /etc/executive-suite-backup/backup.key -d FILE | pg_restore -l | head`

## The `prisma` problem (`npm ci --omit=dev`)

`prisma` is a devDependency and `postinstall` runs `prisma generate`, so `npm ci --omit=dev` fails.
The server never needs `--omit=dev`: the build needs the dev tools anyway, so `release.sh` runs a full
`npm ci`. Nothing has to change in `package.json`. If a lean install is wanted later, the smallest right
fix is to move `"prisma": "^7.10.1"` from devDependencies to dependencies (same version, 7.x only).

## When `deploy/nginx.conf` changed

A release does not touch nginx. Copy the changed blocks into
`/etc/nginx/sites-available/executive-suite-mp.conf`, then `nginx -t`, and only then
`systemctl reload nginx`. Do this before the first `/ride/` link is made: without its blocks the
addresses of the links are written to the access log.

## Files

`deploy/preflight.sh` (look only), `wipe-old.sh`, `setup-server.sh`, `release.sh`, `backup.sh`,
`first-admin.sh`, `two-step-off.sh`, `roles.sql`, `nginx.conf`, `systemd/executive-suite-{web,worker}.service`,
`systemd/executive-suite-backup.{service,timer}`; `scripts/first-admin.mjs`.
