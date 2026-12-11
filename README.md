# Executive Suite

Executive Daily Schedule, Programme Monitoring and Smart Journey Coordination System.

**Status: basic version (Phase 1) built and tested locally.** Not deployed yet.

എക്സിക്യൂട്ടീവിന്റെ ദിവസ പരിപാടികൾ, യാത്രകൾ, പിക്കപ്പുകൾ എന്നിവ PA-മാർ നിയന്ത്രിക്കുന്ന ആപ്പിന്റെ ആസൂത്രണ രേഖകളാണ് ഈ റിപ്പോയിൽ ഉള്ളത്.

## Documents

| File | What it is |
| --- | --- |
| [docs/EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md](docs/EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md) | Master plan in 33 sections: requirements, workflows, UI, stack, architecture, security, costs, roadmap |
| [docs/DATABASE_ERD.md](docs/DATABASE_ERD.md) | PostgreSQL tables, enums, relations, roles |
| [docs/API_SPECIFICATION.md](docs/API_SPECIFICATION.md) | Endpoints, roles, validation and status rules |
| [docs/SECURITY_PLAN.md](docs/SECURITY_PLAN.md) | Threat model and verification checklist (OWASP ASVS 5.0) |
| [docs/IMPLEMENTATION_ROADMAP.md](docs/IMPLEMENTATION_ROADMAP.md) | Phases 0–5 with tasks and acceptance criteria |
| [docs/API_COST_ESTIMATE.md](docs/API_COST_ESTIMATE.md) | VPS and API costs in INR (Basic / Professional / Advanced) |
| [docs/EXECUTIVE_SUITE_PAGE_TRACKER.xlsx](docs/EXECUTIVE_SUITE_PAGE_TRACKER.xlsx) | Excel tracker: development phases, stage-wise tasks, every page and feature, progress |
| [docs/EXECUTIVE_SUITE_PLAN_MALAYALAM.html](docs/EXECUTIVE_SUITE_PLAN_MALAYALAM.html) | മലയാളത്തിലുള്ള പ്ലാൻ അവലോകനം (open in a browser) |

Online copies on claude.ai (private to the owner until shared):

- Master plan (Claude Doc): https://claude.ai/artifact/Qh7FYy4ZjxxHvcZgva482k
- Malayalam overview page: https://claude.ai/artifact/Uuu6DXCaZn5BCsmJ6KfqBm

## What the basic version does

- **Sign-in security:**
  - Email and password; no public sign-up. Administrators **invite** people with a one-time link (valid 3 days, stored only as a hash) or create an account with a temporary password.
  - **Two-step verification** with any authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…): QR code drawn in the browser, backup codes to download. The Global Administrator can **require** it for administrators, administrators and PAs, or everyone (*System configuration → Sign-in security*); covered users must set it up before using the app and cannot turn it off. A Global Administrator or Admin can reset it for someone who lost their phone.
  - **Lockout:** 5 wrong passwords lock the account for 15 minutes; the user gets a notification. Rate limits: 5 sign-ins a minute per address, 3 reset emails per 10 minutes.
  - **Forgot password:** reset link by email, valid 30 minutes, works once; same answer whether or not the account exists. Passwords found in known data breaches (Have I Been Pwned, k-anonymity check) are refused.
  - **New-device alert** in the notification bell, and **Signed-in devices** in *Settings → Sign-in and security* with “Sign out all other devices”.
- **Roles:**
  - **Global Administrator**: system configuration (Telegram bot, API keys, organisation name) and every account. Full access.
  - **Admin (Lead PA)**: the main PA. Sees every executive. Everything a PA does, plus PA and Executive accounts, executive profiles, PA assignments and the audit log (search and CSV export). No system configuration.
  - **PA**: schedule, travel, pickups, tasks, finance, but only for the executives they are assigned to (one primary PA and any number of backups per executive, set under Settings → Executives). A PA with no assignment sees no executive's data.
  - **Executive**: read-only view of their own day and their PAs; can mark a programme en route / ongoing / completed, and gets a “Your car is here” notice when the driver arrives.
- **Dashboard:** today at a glance, “Now / Next up” with a countdown, a “Needs attention” list (start, finish or extend a programme, confirm one that took place, next pickup step, call the driver), conflicts, tasks and travel. It refreshes itself every 20 seconds while open when something changes.
- **Programmes:** create, edit, status changes, “running over” extensions (+15/+30/+45 min), postpone or cancel. Edits from two people at once are caught instead of overwritten.
  - **Clash check while typing:** the form shows the day's other programmes, the travel time from the previous one and to the next, and “Leave … by HH:MM”. Saving a time that clashes needs “Save anyway” and a reason, which goes to the audit log.
  - **Change approval:** once a programme is confirmed, a PA who is not the executive's primary PA cannot move its official time or venue, or cancel it, directly. Their change becomes a request with a reason, and the primary PA or an administrator approves or rejects it (*Programmes → Requests*, and the “Needs attention” list). Cancelling always needs a reason.
  - **Delays carry forward:** when a programme runs over, the later programmes of the day show “Expected about HH:MM, N min late” (dashboard, timeline, programme page). The official time is never changed by the app.
  - **Attachments:** notices, letters, photos and PDFs, up to 5 MB each. The file type is read from the file itself; photos are re-encoded (location data removed); PDFs with scripts or embedded files are refused; files are stored outside the web folder under random names and opened only through an access check (every open is audited). Optional ClamAV scan (`CLAMAV_HOST`).
- **Calendar:** month, week and day views; the hour grid shows programmes side by side when they overlap, travel blocks and conflicts.
- **Travel:** journeys between programmes with legs by own car, arranged car (driver, vehicle, pickup), train or flight, entered by hand. The day planner checks every gap and shows “Leave by” times and conflicts. It never moves official times.
  - **Free travel-time estimate** where no journey is planned yet: the median of earlier real trips between the same two venues, else an earlier plan, else the straight-line distance × 1.4 at 40 km/h (rounded up to 5 minutes). Shown as an estimate, never as a fact.
  - **Departed / Arrived** buttons (also for the executive) record the real times and the **average speed**. Above the limit in *System configuration → Travel safety* (default 70 km/h) the office is alerted in the app.
  - **Drivers & vehicles** lists: pick them when planning a car leg (a vehicle brings its usual driver). Driver phone and licence numbers are stored encrypted; the dashboard lists licences, insurance, fitness, PUC and permits ending within 30 days.
- **Pickup board:** today, tomorrow or this week, in columns Pending → Confirmed → Driver arrived → Picked up, with the driver card sent to the executive.
- **Venues** with Google Maps links (no API key needed) and the programmes held there, **Tasks** (filters by person, priority and due date; change history), **Finance** (advances and expenses in ₹, monthly statement, CSV export), **Reports** (CSV, plus a printable day report with the schedule and an end-of-day summary), **Settings** (on a phone a list of sections, on a desktop a Settings side menu in place of the main one: *Your account* — profile with photo and phone, sign-in and security, Telegram; *Administration* — users, executives, audit log; *System*; staff phones are stored encrypted and photos are cropped, cleaned of metadata and shown only to people who work with that person) and **System configuration** for the Global Administrator (secrets stored encrypted with AES-256-GCM, never shown again).

- **Invitation register:** every invitation the executive receives (letter, email, phone), with the reply-by date. The register shows that day's schedule and any clash before deciding; accept or decline with a note, then mark the acceptance or regret as sent. “Add to schedule” opens the programme form filled in from the invitation. The dashboard reminds the office when replies are due.
- **Programme brief:** a one-page printable brief per programme (when, where, contacts, travel there and after, papers, open tasks, latest changes).
- **Printed sheets are marked Restricted:** the day report and the brief carry “Restricted, prepared for <name> on <time>” and, on paper, a faint diagonal watermark with the same name and time on every page. The day report also lists every change to that day's programmes and travel, so an old printout can be checked.
- **Offline day for the executive:** the executive's phone keeps a copy of today's schedule; when there is no signal the app shows that copy (marked with the time it was saved). Signing out deletes it.
- **Swipe to complete** a task on a phone or tablet (swipe right), besides the tick box.
- **Telegram bot** (optional): each person links their own chat once with a one-time link from *Settings → Telegram*. In the chat, *schedule* shows the months, then the dates, then that day's programmes; *today* and *tomorrow* work directly, and a typed date (15, 15 Jan, 15/01/2027) too. *next* shows the next programme and when to leave. Alerts from the bell are forwarded with only a title and a link to the app. Linking asks for your password again; a password change, a reset or *sign out everywhere* removes the link, and an administrator can see and remove it on the user's page. The bot shows only the executives that person can see in the app, and follows the same two-step verification policy.

- **Reminders** (with the worker running): the morning schedule (06:30) and an end-of-day summary (21:00) in Telegram; a *Leave by* reminder 30 minutes before each departure in the bell (and Telegram); and, to the executive's PAs in Telegram, *Has it started?* / *Has it finished?* questions with buttons (Started, Completed, +15/+30/+45 min). A button does exactly what the same button in the app does. Times are set in *System configuration → Reminders*; reminders never change a programme.
- **Schedule-change alerts:** when a programme in the next 48 hours is added, moved, cancelled, postponed, brought back or removed, the executive and their PAs get a bell alert (and Telegram, title and link only); approved changes are always announced. With the worker running, a *May be late* alert goes out when the forecast says a programme in the next 4 hours will start 10 minutes or more late (running over or travel), again for every further 30 minutes. Official times never change by themselves.
- **People to contact:** up to five contacts per programme (organiser, venue contact) with one-tap Call and WhatsApp buttons; phones are stored encrypted and never sent to Telegram. A notice or letter can be attached while creating the programme.
- **Follow-ups by the worker:** a programme nobody marked as started 30 minutes after its start goes to the Lead PA and the Primary PA. If an earlier programme is running over, the 30 minutes count from the expected start, and alerts older than 2 hours are not sent after the worker was down. A task's assignee is reminded 30 minutes before it is due; the Telegram copy says only "Task due at HH:MM", and the task text stays in the app. In Telegram, *Other…* on the *Has it finished?* question names the programme and asks for any number of minutes (5–240) in the very next message.
- **Programme list:** the Lead PA and Global Admin can filter by PA.
- **Worker status:** *System configuration → Background worker* shows whether the worker is running; *Settings → Telegram → Send a test message* checks your own chat.

Not in the basic version (later phases, see the roadmap): web push, live train/flight status APIs, Google Routes travel times, AI assistant, live location.

## Stack (versions checked 10 Dec 2026)

Next.js 16.5 (App Router, Cache Components) · React 19.3 · TypeScript · Tailwind CSS 4 · PostgreSQL 18 · Prisma 7 · Better Auth 1.7 (two-factor) · Zod 4. Tests: Vitest, Playwright + axe (development only).

Designed mobile-first for phones and tablets, and also works on desktop. Interface text is English.

## Run it locally (Windows, macOS or Linux)

Needs Node.js 22 or newer and PostgreSQL 18 installed (only its programs are used: the app runs its own database cluster in `.dev/pgdata` on port 5433, separate from any existing PostgreSQL service).

```bash
npm install
npm run db:setup      # first time: creates the local database, its two roles and .env
npm run db:seed       # demo data: users, executive, Kerala example day (run again on a later day to move the demo day to today)
npm run dev           # http://localhost:3000
```

The demo logins (Global Admin, Admin/Lead PA, PA, Executive) are written to `.dev/demo-logins.json` (never committed). After a restart of the computer run `npm run db:start` before `npm run dev`.

**Try it on a phone or tablet** on the same Wi-Fi: run `npm run dev:lan` instead of `npm run dev` and open the address it prints (for example `http://192.168.1.20:3000`). Use this only on a trusted home or office network; if Windows asks, allow Node.js on private networks only.

**Uploaded files** (attachments, staff photos) go to `.dev/uploads/` in development. In production set `UPLOAD_DIR` to a folder outside the app, owned by the app user and backed up (see `.env.example`).

**Telegram bot:** create a bot with @BotFather, then as Global Administrator enter its username and token in *System configuration → Telegram bot*.
- Development (no public address needed): run `npm run worker` next to `npm run dev`. It asks Telegram for new messages (long polling), forwards alerts every 10 seconds and sends the timed reminders. `npm run reminders:check -- --at "2026-12-11 06:35"` shows what would be sent at that India time, without sending anything.
- Production (HTTPS): run `npm run telegram:webhook set https://your.domain` once, so Telegram sends messages to `/api/telegram/webhook` with a secret header derived from `SETTINGS_ENCRYPTION_KEY`; keep `npm run worker` running (PM2) for forwarding alerts. `npm run telegram:webhook delete` switches back to polling.

**Email:** without SMTP settings, development writes password-reset and invitation emails to `.dev/mail/` (never committed) instead of sending them. Production needs *System configuration → Email (SMTP)*; TLS is mandatory (STARTTLS on 587/25/2525, implicit TLS on 465).

If PostgreSQL is not on the PATH, set `PG_BIN` to its `bin` folder (for example `C:\Program Files\PostgreSQL\18\bin`).

## Checks

```bash
npm run typecheck && npm run lint && npm test   # types, lint, unit tests (conflict engine, time, CSV)
npx playwright install chromium                 # once
npm run test:e2e                                # sign-in, roles, flows, layout at 390/820/1180/1440 px, accessibility
npm run build
```

## Known items

- `npm audit` reports high-severity findings in `effect`, a dependency of the Prisma **CLI** (development tool, not shipped in the app). The suggested fix downgrades Prisma to 6, so it is left until Prisma publishes a fix.
- **Behind a proxy (production):** rate limits and lockout notices use the client address from `X-Real-IP`. Nginx must set it from the real connection (`proxy_set_header X-Real-IP $remote_addr;`) and the app must not be reachable except through Nginx; otherwise a client could fake its address.
- Security is reviewed against docs/SECURITY_PLAN.md; no system can be declared free of vulnerabilities, so keep dependencies updated and re-run the checks.
- **PDF attachments:** the active-content check reads plain and `#xx`-escaped names but cannot see inside compressed object streams. In production set `CLAMAV_HOST` so uploads are virus-scanned; PDFs are always served as downloads in a sandbox.
- **Invitation phones** (invitation register) are stored as typed, not sealed like staff, driver and programme-contact phones. Seal them before keeping real numbers there at scale.
- **Upgrading an older database:** migration `programme_contacts` moves organiser names into programme contacts and drops the old plain `organiserPhone` column. It stops with an error, before changing anything, if any programme still has an organiser phone (no install with real numbers existed when it was written). On such a database, write down those numbers, clear the column, run the migration, then add the people as contacts in the app so their phones are sealed.
- **Upgrading an older database:** migration `drop_plain_driver_phone` removed the old plain driver-phone column without copying it. A fresh install is unaffected; an existing install with real numbers must seal them first.
