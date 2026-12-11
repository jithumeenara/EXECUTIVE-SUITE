@AGENTS.md

# Executive Suite: notes for coding agents

PA-operated app for an executive's daily programmes, travel and pickups. The plan is in `docs/`; the master plan is `docs/EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md`.

## Stack (pinned, checked 10 Dec 2026)

- Next.js 16.5 App Router with `cacheComponents` + `partialPrefetching`; React 19.3; TypeScript strict; Tailwind CSS 4 (Turbopack loader).
- PostgreSQL 18; Prisma **7** (`prisma-client` generator, output `src/generated/prisma`, `@prisma/adapter-pg`, config in `prisma7.config.ts`). Never install `prisma@latest` (that is the 8.x line).
- Better Auth 1.7: email + password (sign-up disabled; admins create users), TOTP two-factor, admin plugin with roles `superadmin` (Global Administrator), `admin` (Admin / Lead PA), `pa`, `executive`. The plugin's HTTP endpoints `/api/auth/admin/*` are blocked; user management goes through Server Actions that enforce `assignableRoles` / `canManageAccount` (src/lib/permissions.ts).
- Zod 4 for every input. Vitest for unit tests. Playwright + axe are **dev-only test tools**, never app dependencies.

## Rules

- Server Actions and Route Handlers are public endpoints: start each one with `authorize(roles)` from `src/lib/authz.ts`, then validate with Zod, then scope by `visibleExecutiveIds`/`assertExecutiveVisible` (tasks: `taskScope`). Pages call `requireUser()`.
- Visibility: superadmin and admin see every executive; a PA sees only executives in `ExecutiveAssignment` (primary or backup; none means nothing); an executive sees only their own profile. When a record is updated or deleted, check the executive of the **existing** record, not only the one in the form. Option lists (`src/server/options.ts`) are scoped the same way.
- The dashboard polls `/api/live` (a hash of the latest audit and notification ids, `no-store`) and refreshes when it changes. Any new mutation that writes `audit()` is picked up automatically.
- Every mutation writes `audit(tx, …)` inside the same transaction. The `audit_logs` table is append-only for the runtime role.
- Never change official programme times automatically. The conflict engine (`src/lib/conflicts.ts`) only reports and suggests.
- A confirmed programme's official time, venue or cancellation changes only through `ProgrammeChangeRequest` unless the user is an approver (Global Admin, Admin, or that executive's Primary PA; `src/server/change-requests.ts`). Cancelling always needs a reason.
- Personal data in fields: driver phone/licence, staff phone and programme-contact phone are sealed with `sealField` (`src/lib/field-crypto.ts`, own AAD per field); never put them in audit summaries or logs. Staff contact data lives in `StaffProfile`, not in the Better Auth `user` row.
- Uploads (`src/server/attachments.ts`, `src/server/staff.ts`): type from magic bytes, images re-encoded with sharp (metadata dropped), random names under `UPLOAD_DIR`, served only by access-checked Route Handlers with a sandbox CSP. Wrap dynamic upload paths in `/*turbopackIgnore: true*/`.
- Route Handlers that read the request call `await connection()` first (never prerendered).
- Store times in UTC; show IST through `src/lib/time.ts`. Store money as integer paise.
- After a mutation: `revalidatePath("/", "layout")`, then `redirect`. Reads of the session or the database must sit under `<Suspense>` (Cache Components).
- The UI text is English only. Design mobile-first (390 px phone, 820/1180 px tablet, 1440 px desktop). Use the components in `src/components/ui.tsx`.
- Do not export helpers from `"use server"` files: every export there becomes an endpoint.
- System configuration (`/settings/system`) is `SYSTEM_ADMINS` only. Secrets go through `sealSecret` (src/lib/secret-box.ts) with SETTINGS_ENCRYPTION_KEY; never return them to the browser or write them to logs or the audit log.
- Sign-in hardening lives in `src/lib/auth.ts` (lockout hooks, reset email, HIBP) and `src/server/security-events.ts`. The 2FA policy (`security.require2fa`) is enforced by `requireUser`/`authorize` (redirect to `/setup-two-step`) and by the auth route (no `/two-factor/disable` for covered roles). Public pages: `/login*`, `/invite/[token]` (token is the only key; stored as SHA-256).
- Email goes through `src/server/mailer.ts` (SMTP from System configuration; dev outbox `.dev/mail/`).
- Never commit `.env`, `.dev/` or credentials. Demo logins live only in `.dev/demo-logins.json`.
- Telegram (`src/server/telegram/`): the bot handler `handleUpdate` is shared by the webhook (`/api/telegram/webhook`, secret header = HMAC of SETTINGS_ENCRYPTION_KEY) and long polling in the worker (`scripts/worker.ts`, run with `tsx --conditions=react-server`). A chat is linked only by a one-time code (stored as SHA-256) and is checked against both chat id and Telegram user id; replies use `executiveIdsFor` (src/server/visibility.ts), the same scope as the app. Forwarded alerts carry the title and an app link only, never personal data. Who may use Telegram (bot, reminders, forwarding) is one rule: `telegramRole` (src/server/telegram/links.ts). Linking needs the password again; `dropTelegramLink` runs on password change/reset, sign-out everywhere, role change, block and 2FA reset.
- Programme status changes go through `src/server/programme-status.ts` (web actions and Telegram buttons alike; channel recorded). Postponing needs a reason; postponing a protected programme, bringing back a cancelled/postponed one, and deleting anything beyond Draft/Planned need an approver. Putting a programme back on the schedule (from Draft, Cancelled or Postponed) runs the same clash check as saving it ("Save anyway" + reason). Telegram "running over" buttons carry the end they showed, so only the first answer extends.
- Timed reminders (`src/lib/reminders.ts` pure, `src/server/reminders.ts`): the worker runs them every minute; each is claimed once in `reminder_log` before sending. Settings in System configuration → Reminders. Dry run: `npm run reminders:check -- --at "YYYY-MM-DD HH:MM"`. Reminders only tell people, never change a programme. Leave-by times everywhere use `leaveBy()` (src/lib/conflicts.ts).
- Schedule-change alerts (`src/server/schedule-alerts.ts`, rule in `src/lib/schedule-alerts.ts`): every path that adds, moves (also to another executive: both are told), cancels, postpones, brings back or deletes a programme on the schedule (`ON_SCHEDULE`) calls `alertScheduleChange(tx, …)` inside its transaction (executive + assigned PAs, never the actor; 48-hour window; confirmed programmes and approved changes always). The worker also sends *May be late* alerts from the forecast without drafts (`runAtRiskAlerts`, claimed in `reminder_log` inside the same transaction, once per programme slot and 30-minute delay step). Titles go out as one line (`oneLine`); the Telegram outbox sends critical alerts first and at most 3 per person per run. Alerts are bell notifications (forwarded to Telegram as title and link), with no phone numbers.
- Worker heartbeat: `worker_heartbeats` row written every 30 s (`src/server/worker-status.ts`); System configuration shows Running/Stopped (3 minutes).
- Programme contacts (`ProgrammeContact`, up to `MAX_CONTACTS` = 5; `src/lib/programme-contacts.ts` pure, `src/server/programme-contacts.ts`): saved with the programme form (replaced as a whole inside `saveProgramme`), shown with `ContactList` (Call `tel:` and WhatsApp `wa.me` links, mobiles only) to anyone who may see the programme. Phones never go to Telegram, notifications, the audit log or the offline copy; Telegram `/next` shows names and an app link. A new programme may carry a notice file (same checks as attachments, stored only if the whole save succeeds).
- Invitation register (`EventInvitation`, `/invitations`; the `Invitation` model is the account invitation). Accepting never creates a programme by itself: “Add to schedule” opens `/programmes/new?invitation=<id>` and `saveProgramme` links it, so the clash check runs. Printable sheets use `RestrictedMark` (src/components/restricted-mark.tsx) and `changeLog` (src/server/change-log.ts, office staff only).
- Executive offline copy lives in the browser only (`es.offlineDay.v1`); sign-out and the login page delete it. `public/sw.js` caches only `/offline.html`.
- Not in the basic version: web push, train/flight APIs, Google Routes API, AI.

## Commands

`npm run dev` (or `dev:lan` for phones on the same Wi-Fi) · `npm run typecheck` · `npm run lint` · `npm test` · `npm run test:e2e` · `npm run build`
Database: `npm run db:setup` (first time) · `db:start` / `db:stop` · `db:migrate` · `db:seed`
