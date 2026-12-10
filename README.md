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

- **Sign-in** with email and password, optional authenticator-app two-factor, 5 attempts a minute. Admins create accounts (no public sign-up).
- **Roles:**
  - **Global Administrator**: system configuration (Telegram bot, API keys, organisation name) and every account. Full access.
  - **Admin (Lead PA)**: the main PA. Everything a PA does, plus PA and Executive accounts, executive profiles and the audit log. No system configuration.
  - **PA**: schedule, travel, tasks, finance.
  - **Executive**: read-only view of their own day; can mark a programme en route / ongoing / completed.
- **Dashboard:** today at a glance, “Now / Next up”, conflicts, tasks, upcoming travel.
- **Programmes:** create, edit, status changes, “running over” extensions (+15/+30/+45 min), postpone or cancel. Edits from two people at once are caught instead of overwritten.
- **Calendar:** month view with a day plan.
- **Travel:** journeys between programmes with legs by own car, arranged car (driver, vehicle, pickup), train or flight, entered by hand. The day planner checks every gap and shows “Leave by” times and conflicts. It never moves official times.
- **Venues** with Google Maps links (no API key needed), **Tasks**, **Finance** (advances and expenses in ₹, monthly statement, CSV export), **Reports** (CSV), **Settings** (profile, password, two-factor, users, executives, audit log) and **System configuration** for the Global Administrator (secrets stored encrypted with AES-256-GCM, never shown again).

Not in the basic version (later phases, see the roadmap): Telegram bot, background reminders and web push, live train/flight status APIs, Google Routes travel times, AI assistant, live location.

## Stack (versions checked 10 Dec 2026)

Next.js 16.5 (App Router, Cache Components) · React 19.3 · TypeScript · Tailwind CSS 4 · PostgreSQL 18 · Prisma 7 · Better Auth 1.7 (two-factor) · Zod 4. Tests: Vitest, Playwright + axe (development only).

Designed mobile-first for phones and tablets, and also works on desktop. Interface text is English.

## Run it locally (Windows, macOS or Linux)

Needs Node.js 22 or newer and PostgreSQL 18 installed (only its programs are used: the app runs its own database cluster in `.dev/pgdata` on port 5433, separate from any existing PostgreSQL service).

```bash
npm install
npm run db:setup      # first time: creates the local database, its two roles and .env
npm run db:seed       # demo data: users, executive, Kerala example day
npm run dev           # http://localhost:3000
```

The demo logins (Global Admin, Admin/Lead PA, PA, Executive) are written to `.dev/demo-logins.json` (never committed). After a restart of the computer run `npm run db:start` before `npm run dev`.

**Try it on a phone or tablet** on the same Wi-Fi: run `npm run dev:lan` instead of `npm run dev` and open the address it prints (for example `http://192.168.1.20:3000`). Use this only on a trusted home or office network; if Windows asks, allow Node.js on private networks only.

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
- Security is reviewed against docs/SECURITY_PLAN.md; no system can be declared free of vulnerabilities, so keep dependencies updated and re-run the checks.
