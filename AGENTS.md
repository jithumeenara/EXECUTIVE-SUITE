<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

# Working rules

These apply to every change. The project notes further down explain how this app does each of them.
Also read `DESIGN.md` before changing a screen and `BUGS.md` before starting a feature.

## Bug rules, for every change

1. Empty data never crashes: show an empty state.
2. Lists update after a save without a full page reload (`revalidatePath` in the action).
3. No silent errors: a failed user action shows a short message.
4. "Saved" is shown only after the server confirms. Check 4xx and 5xx answers.
5. Every create, claim, send, approve, money and delete button locks on the first click and shows
   that it is working until the server answers. It unlocks on failure, with a message. The server
   also counts a repeated request once (conditional update or unique key), so a double click, a
   Telegram retry or a worker restart does nothing the second time.
6. Search that runs while typing is debounced when it asks the server, and only the newest answer is
   shown.
7. No refresh loops. Background polling rests while the tab is hidden (`LiveRefresh` does).
8. Emails are trimmed, lowercased and compared without regard to case.
9. Upload size limits agree in the browser, the server and the proxy; a file that is too big says so.
10. Times keep their time zone: stored in UTC, worked out and shown in IST through `src/lib/time.ts`.
    Never use the server's own local date or hours.

## Data safety: never broken, not even to fix an error

- Never reset, drop, truncate or bulk delete any database. For a schema change write a migration
  (skill `create-migration`) and stop; if one fails, show the error and wait.
- Deleting a user never deletes business data.
- The development database holds data the user typed in: no seed, cleanup or test against it without
  asking. Tests use the e2e database.

## Security, for every new page, Server Action and Route Handler

- Check the role and the ownership (which executive) on the server before any read or write.
- Copy allowed fields one by one. Users never set their own role, executive, limits, status or ids.
- Validate on the server; parameterised SQL only; sanitise any HTML that is rendered.
- Check uploads by their bytes. Rate limit public and paid paths.
- Return only what the screen needs: no secrets, no stack traces.
- Integration keys and secrets are set in System configuration and stored encrypted. Env files are
  only for infrastructure.

## Tests and working method

- Money, sign-in, permission and returning bugs: first a failing test, shown red, then the smallest
  fix. Never edit, skip or loosen a test to make it pass.
- If the same fix fails twice, stop and explain, and suggest the last good commit.
- "Done" means run in a browser or on a device and shown, with no console errors (skill `verify`).
  Passing unit tests alone is not done.
- Before every push: the `security-reviewer` agent, plus attack tests on the changed pages and
  actions against the local test server only (another account, no login, bad signature, large upload,
  server-side requests to inside addresses, injection, rate limit). Put the results in the push
  summary, and scan the staged files for secrets.
- Commit and push only when the user asks. Never force push.
- Cheap model for lookups (`scout`), middle model for sub-tasks, the biggest model only for the
  security review. No sub-agents for small work.
- Never install a tool or MCP server that sends code or conversations to a third party.
- Before starting a feature, say whether a red bug is open in `BUGS.md`.

## Skills and agents in `.claude/`

- Screens: `ui-review` (code against the rules), `verify` (the running app), `break-ui` (worst-case
  data), `mobile-native`, `emil-design-eng`, and for motion `review-animations`,
  `improve-animations`, `remove-animations`, `animation-performance`.
- `playwright-cli`: the browser. Only against localhost and never attached to the user's own browser.
- `create-migration`: database changes.
- Agents: `scout` (lookups, read-only), `security-reviewer` (read-only).

# Executive Suite: notes for coding agents

PA-operated app for an executive's daily programmes, travel and pickups. The plan is in `docs/`; the master plan is `docs/EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md`.

## Stack (pinned, checked 10 Dec 2026)

- Next.js 16.5 App Router with `cacheComponents` + `partialPrefetching`; React 19.3; TypeScript strict; Tailwind CSS 4 (Turbopack loader).
- PostgreSQL 18; Prisma **7** (`prisma-client` generator, output `src/generated/prisma`, `@prisma/adapter-pg`, config in `prisma7.config.ts`). Never install `prisma@latest` (that is the 8.x line).
- Better Auth 1.7: email + password (sign-up disabled; admins create users), TOTP two-factor, admin plugin with roles `superadmin` (Global Administrator), `admin` (Admin / Lead PA), `pa`, `executive`, `staff` (a staff member's login). The plugin's HTTP endpoints `/api/auth/admin/*` are blocked; user management goes through Server Actions that enforce `assignableRoles` / `canManageAccount` (src/lib/permissions.ts).
- Zod 4 for every input. Vitest for unit tests. Playwright + axe are **dev-only test tools**, never app dependencies.

## Rules

- Server Actions and Route Handlers are public endpoints: start each one with `authorize(roles)` from `src/lib/authz.ts`, then validate with Zod, then scope by `visibleExecutiveIds`/`assertExecutiveVisible` (tasks: `taskScope`). Pages call `requireUser()`. Without a role list both let in every role EXCEPT `staff` (closed by default); a page or action a staff login may use passes `EVERYONE` and shows staff their own view.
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
- Two languages, English (default) and Malayalam, switched by the EN | മ toggle (`LanguageToggle`: phone header, desktop side bar, sign-in card, Settings). The choice is the `es-lang` cookie plus `User.locale` (for Telegram/alerts later); no URL prefixes. Malayalam text uses the Anek Malayalam font (the whole page when മ is chosen: `[lang="ml"]` in globals.css). Dates in the chosen language: `src/i18n/dates.ts`. Conflict alerts are worded from `Issue.facts` by `issueText(issue, locale)` (src/lib/issue-text.ts): a one-line title, the detail opens on tap (`<details>` in `IssueList`); the travel row between programmes works the same way. `Issue.message`/`suggestion` stay English for form errors, logs and the API. Words live in `src/i18n/dictionaries/en.ts` and `ml.ts` (same keys, enforced by the `Strings<T>` type and `tests/unit/i18n.test.ts`); server code uses `await getDictionary()` (`src/i18n/server.ts`), client components `useT()` (`src/i18n/client.tsx`), placeholders `fmt("{name}", …)`. Pages get the provider from their layout (`<Suspense><LanguageProvider>`). `setLanguage` (src/i18n/actions.ts) is the one Server Action without `authorize()`: it only sets the caller's own cookie and own `locale`. New UI text goes in both dictionaries: short, plain, one idea per line. Pages not yet moved to the dictionaries are still English (being converted phase by phase). Design mobile-first (390 px phone, 820/1180 px tablet, 1440 px desktop). Use the components in `src/components/ui.tsx`.
- Main places (`primary` in `src/components/shell/nav-items.ts`): Today (`/`) · Schedule (`/calendar`) · Travel (`/travel`) · Tasks (`/tasks`); everything else (Money, and Staff for Global Admin + Lead PA) sits under More (phone bottom bar) or the quiet "More" list in the desktop side bar. Today shows only now/next, "Needs you" (`ActionQueue`, hidden when empty), the day list and alerts. Redesigns rebuild a page completely rather than patching it, and change the shared template (shell, `ui.tsx`, card style, colours) too where it stands in the way of a simple page.
- Staff (`/settings/staff`, Settings → Staff, `USER_MANAGERS` only: Global Admin + Admin (Lead PA); a PA or executive sees no staff; old `/staff` and `/travel/fleet/drivers/*` addresses redirect in `next.config.ts`): one list. Every person has a category (`StaffCategory`: name, Malayalam name, optional licence name such as "Arms licence", `drives`), managed in System configuration → Staff categories (`SYSTEM_ADMINS`, `src/app/(app)/settings/system/category-actions.ts`; a category in use cannot be removed; turning `drives` off clears it as default driver of vehicles; removing its licence name removes its people's licence details, audited; names are unique without regard to case, index `staff_categories_name_lower_key`; a staff save reads the category `FOR SHARE` and a category change locks it `FOR UPDATE`, so `isDriver` never drifts; executives carry no category). Office staff = accounts (category on `StaffProfile.categoryId`, else the role; set in the Users Edit popup) plus staff without a login whose category does not drive. Staff without a login are `Driver` rows with `categoryId`; `isDriver` is copied from the category's `drives` (kept in step when the category changes); licence number/expiry are kept only when the category has a licence name, `kind` PERSONAL/RELIEF only for driving categories. Added and edited with one form (`/settings/staff/new?category=<id>|driver`; nothing is chosen without it, and a category with another licence starts with empty licence fields; `/settings/staff/[id]`, `src/app/(app)/settings/staff/actions.ts`). Driver pickers (journeys, vehicles) list only `isDriver` rows. Category names for the page language: `src/server/staff-categories.ts`.
- Staff logins (custom, decided by the Global Administrator only; `src/app/(app)/settings/staff/login-actions.ts`, card "Login" on `/settings/staff/[id]`): `Driver.userId` links a staff row to its account. Two kinds, one source of truth each (`applyStaffAccess`, `src/server/staff-login.ts`): **Limited** = role `staff` + `StaffAccess` (days: today / today and tomorrow / all; trips: own / all; may mark own trips, mark programmes, see phone numbers) + the chosen executives (`StaffAccessExecutive`); **Works as PA** = role `pa` + `ExecutiveAssignment` (Backup; Primary rows are kept), no `StaffAccess`. A category holds the first choices (`StaffCategory.access*`, System configuration → Staff categories); the person's own are final. Rules are pure in `src/lib/staff-access.ts` (IST days; something that runs past midnight, or a trip not arrived yet, still counts); everything a staff login reads goes through `src/server/staff-view.ts` and is shown by `src/app/(app)/_staff/*`: never give those pages an office query, never show drafts, booking numbers or journey notes. Staff may open only Today, Schedule, Travel, Tasks, Notifications (task and sign-in kinds), Settings → Security. No Telegram for role `staff`. A login without email is a user name stored as `<name>@staff.invalid` (`src/lib/login-name.ts`; show `loginLabel(email)`, never the raw address; the mailer skips `.invalid`; normal accounts and invitations cannot use the domain). For a linked person the phone and name live on the Driver row (kept in step with `User.name`), the role cannot be changed under Users, and marking them not active blocks the login (`NOT_WORKING_HERE`), active again lifts only that block.
- Limits of a staff login: a trip is marked only at the ends the person drives (`tripEnds`: Departed = driver of the first leg, Arrived = driver of the last; legs by `position`), and "now" never replaces a time already recorded. `saveExecutivePas` lets only the Global Administrator add, remove or promote a login that has a Staff row. `/api/auth/update-user` is closed over HTTP (`isSelfEditPath`); names change through Server Actions. Wrong passwords for unknown names are counted in memory so the lockout answer is the same.
- Add popup (`QuickAdd`, `src/app/(app)/programmes/quick-add.tsx`, on Schedule and Today): title, place, day, start, length. `quickAddProgramme` copies its own few fields into the same `save()` as the full form (clash check, alerts, audit), refuses a day that has passed and adds the same title at the same time once (advisory lock). The answer (green, amber, red, not known) comes from `/api/programmes/check` (`tone`, `texts`, `leave` in the person's language; rules in `src/lib/quick-add.ts`): unknown travel is never shown green. The full form still takes a past day, to record what already happened.
- Forms: `ActionForm` (fields), `QuickActionForm` (one tap, refusal shown), `LockForm` (plain Server Action). All lock on the first tap; never write a bare `<form action={…}>`. `extendProgramme` needs `end`, the expected end the page showed (`shownEnd`), so a repeated or stale tap adds nothing.
- Telegram by phone share (`src/server/telegram/phone-link.ts`, `src/lib/phone-match.ts`): `/start` in an unlinked chat offers a `request_contact` button; a contact counts only when its `user_id` is the sender's. Both numbers become full international digits before comparing (`sharedKey`: Telegram's number as given; `storedKey`: an Indian mobile typed without code gets 91, a number typed with +/00 keeps its code, landlines and short numbers never match), and the number must match exactly one person (an account's `StaffProfile` phone or an active `Driver` phone). For an account the share only makes a `TelegramLinkRequest` (10 minutes; bell notice; the bot's answer does not name anyone); the link is made when the person confirms in Settings → Telegram with their password (`confirmTelegramRequest`, `telegramRole` checked again) or refuses ("Not me"). A phone change, `dropTelegramLink` or a code link removes the request. Staff without a login get a `DriverTelegramLink` at once: their chat only receives messages (no schedule, no commands but `/unlink`); it ends when their phone changes or they stop working here, or by "End Telegram link" on their page. Every link change on a chat holds `lockTelegramChat` (advisory lock), so a chat holds one link only (account or staff). 5 shares an hour per chat (in memory). Staff without a login are office-wide (only Global Admin and Lead PA add or edit them); decide per-executive scope before drivers get trip messages (phase D).
- Settings: `/settings` is a list (phone) / overview (desktop) of sections; each section is its own page (`/settings/profile`, `/settings/security`, `/settings/telegram`, `users`, `executives`, `audit`, `system`). The menu is `settingsFor(role)` in `src/components/shell/settings-items.ts`; inside `/settings` the desktop side bar shows that menu instead of the main one (with "Back to the app"). The menu only hides links: every page still checks the role.
- There is only ONE Global Administrator: `assignableRoles` never offers `superadmin` (create, invite, role change), old invitations for it are refused, the database enforces it (partial unique index `one_global_admin`), and the role moves only by `handOverGlobalAdmin` (password again, under `lockAccountChanges`; the old one becomes Admin (Lead PA); both are signed out and their Telegram links end).
- Accounts (`src/server/accounts.ts`): deleting is real (`deleteAccount`): sign-in data, sessions, tokens, phone, photo, Telegram, assignments, grants and limits go; the row stays as a tombstone (name kept for history, email `deleted-<id>@deleted.invalid`, banned, `deletedAt`), so the email can be used again; that domain is refused for new accounts. Delete, block and role change run under `lockAccountChanges` and `assertNotLastGlobalAdmin`, re-reading actor and target inside the transaction. Sensitive admin steps re-enter the admin's own password through `confirmOwnPassword` (lockout checked, failures counted). An Admin's create/delete limits (`AccountLimit`, set by a Global Administrator) are taken atomically (`takeCreate`/`takeDelete`); invitations count when made and are given back when cancelled. `AccessGrant EDIT_EXECUTIVES` lets an Admin or PA edit details of executives they see; adding executives and choosing the linked login stay with `USER_MANAGERS`. `getCurrentUser` reads role/ban/deletion/grants from the database on every request. Better Auth endpoints that change the account need a fresh session (`isAccountChangePath`), not the cookie cache. The Users list Edit popup (`editUser`: name, phone, role) also posts what it showed (`nameWas`/`phoneWas`/`roleWas`): only changed fields are written, and a field someone else changed since the page was shown is refused under the lock; role changes are audited inside the transaction. `npm run test:cleanup` deletes e2e accounts (local database only).
- Do not export helpers from `"use server"` files: every export there becomes an endpoint.
- System configuration (`/settings/system`) is `SYSTEM_ADMINS` only. Secrets go through `sealSecret` (src/lib/secret-box.ts) with SETTINGS_ENCRYPTION_KEY; never return them to the browser or write them to logs or the audit log.
- Sign-in hardening lives in `src/lib/auth.ts` (lockout hooks, reset email, HIBP) and `src/server/security-events.ts`. The 2FA policy (`security.require2fa`) is enforced by `requireUser`/`authorize` (redirect to `/setup-two-step`) and by the auth route (no `/two-factor/disable` for covered roles). Public pages: `/login*`, `/invite/[token]` (token is the only key; stored as SHA-256).
- Email goes through `src/server/mailer.ts` (SMTP from System configuration; dev outbox `.dev/mail/`).
- Never commit `.env`, `.dev/` or credentials. Demo logins live only in `.dev/demo-logins.json`.
- Telegram (`src/server/telegram/`): the bot handler `handleUpdate` is shared by the webhook (`/api/telegram/webhook`, secret header = HMAC of SETTINGS_ENCRYPTION_KEY) and long polling in the worker (`scripts/worker.ts`, run with `tsx --conditions=react-server`). An account's chat is linked only by a one-time code (stored as SHA-256) or by a phone-share request confirmed with the password (below) and is checked against both chat id and Telegram user id; replies use `executiveIdsFor` (src/server/visibility.ts), the same scope as the app. Forwarded alerts carry the title and an app link only, never personal data. Who may use Telegram (bot, reminders, forwarding) is one rule: `telegramRole` (src/server/telegram/links.ts). Linking needs the password again; `dropTelegramLink` runs on password change/reset, sign-out everywhere, role change, block and 2FA reset.
- Programme status changes go through `src/server/programme-status.ts` (web actions and Telegram buttons alike; channel recorded). Postponing needs a reason; postponing a protected programme, bringing back a cancelled/postponed one, and deleting anything beyond Draft/Planned need an approver. Putting a programme back on the schedule (from Draft, Cancelled or Postponed) runs the same clash check as saving it ("Save anyway" + reason). Telegram "running over" buttons carry the end they showed, so only the first answer extends. What happened (En route, Ongoing, Completed, running over) is recorded only from the programme's IST day (early on the day is fine; En route also from 6 h before the start), checked in `setProgrammeStatus`/`extendProgrammeBy` and when an already-recorded programme is moved (`src/lib/programme-timing.ts`); journeys may be marked under way/completed from 12 h before departure. One-tap status forms use `QuickActionForm` (src/components/form.tsx) so refusals show under the button.
- Timed reminders (`src/lib/reminders.ts` pure, `src/server/reminders.ts`): the worker runs them every minute; each is claimed once in `reminder_log` before sending. Settings in System configuration → Reminders. Dry run: `npm run reminders:check -- --at "YYYY-MM-DD HH:MM"`. Reminders only tell people, never change a programme. Leave-by times everywhere use `leaveBy()` (src/lib/conflicts.ts).
- Schedule-change alerts (`src/server/schedule-alerts.ts`, rule in `src/lib/schedule-alerts.ts`): every path that adds, moves (also to another executive: both are told), cancels, postpones, brings back or deletes a programme on the schedule (`ON_SCHEDULE`) calls `alertScheduleChange(tx, …)` inside its transaction (executive + assigned PAs, never the actor; 48-hour window; confirmed programmes and approved changes always). The worker also sends *May be late* alerts from the forecast without drafts (`runAtRiskAlerts`, claimed in `reminder_log` inside the same transaction, once per programme slot and 30-minute delay step). Titles go out as one line (`oneLine`); the Telegram outbox sends critical alerts first and at most 3 per person per run. Alerts are bell notifications (forwarded to Telegram as title and link), with no phone numbers.
- Other worker jobs (each runs on its own every minute, claimed once in `reminder_log` inside its transaction): `runEscalations` (not marked started 30 min after the forecast start, within 2 hours → Lead PAs + Primary PA; status checked again in the transaction), `runTaskReminders` (assignee, 30 min before due, key includes the assignee; the title carries only the time, the task text stays in the body). The job and the dry run share one query (`unmarkedNow`, `tasksNow`); `npm run reminders:check` lists all of them. Telegram "Other…" (verb `xoth`) checks the programme at tap time, names it, and stores `x:<programme>:<end tag>` in `TelegramLink.pendingMonth`; only the very next message counts (anything else clears it), and the number extends through `extendProgrammeBy` with the same end tag. Running-over buttons without a valid end tag are refused, and Telegram extensions more than 12 h after the expected end are refused.
- Worker heartbeat: `worker_heartbeats` row written every 30 s (`src/server/worker-status.ts`); System configuration shows Running/Stopped (3 minutes).
- Programme contacts (`ProgrammeContact`, up to `MAX_CONTACTS` = 5; `src/lib/programme-contacts.ts` pure, `src/server/programme-contacts.ts`): saved with the programme form (replaced as a whole inside `saveProgramme`), shown with `ContactList` (Call `tel:` and WhatsApp `wa.me` links, mobiles only) to anyone who may see the programme. Phones never go to Telegram, notifications, the audit log or the offline copy; Telegram `/next` shows names and an app link. A new programme may carry a notice file (same checks as attachments, stored only if the whole save succeeds).
- Invitation register (`EventInvitation`, `/invitations`; the `Invitation` model is the account invitation). Accepting never creates a programme by itself: “Add to schedule” opens `/programmes/new?invitation=<id>` and `saveProgramme` links it, so the clash check runs. Printable sheets use `RestrictedMark` (src/components/restricted-mark.tsx) and `changeLog` (src/server/change-log.ts, office staff only).
- Dashboard "Where <executive> is now" (`src/lib/where-now.ts`, pure): from what was marked (programme status events that change the status, journey Departed/Arrived), never live location; the most recent mark wins (a programme mark counts no later than its end); an unmarked programme on now beats an older finished/arrived mark or a long-overdue Ongoing.
- Venue form "Google Maps link or coordinates" (`src/lib/maps-link.ts` pure, `src/server/maps-link.ts`, Server Action `findMapsCoordinates`; no extra API route): plain coordinates (decimal or degrees) are read with no request; for links the order is pin (`!3d!4d`) → lat,lng query → Place ID (Places API Place Details, Essentials fields) → place/address text (Places API Text Search, biased to the link's map view and refused beyond 25 km of it) → map centre (`@` or `ll=`, approximate); each result carries `source` + `confidence`. Short links (share.google, maps.app.goo.gl, goo.gl/maps) are followed by redirects only through `guardedHttp` (node:https; host names only, Google hosts and places.googleapis.com only; DNS checked at connect time, IPv4 private/loopback/link-local/metadata refused, IPv6 only global unicast minus Teredo/6to4/documentation; 5 hops, loop check, 64 KB, only a short-link host's own page is read; a Google `/search` page is never opened; a consent page is read only from consent.google.* to Google Maps). One deadline (12 s) covers the whole look-up. The Places key is the `maps.apiKey` secret (System configuration) or `GOOGLE_MAPS_API_KEY`; it never reaches the browser, logs or messages. Places calls are capped per office and IST day (`maps.dailyLimit`, default 100, counted in `reminder_log` under an advisory lock). Without a key, a place-only link (share.google usually ends at a Google search "map of <address>") returns `API_KEY_MISSING` and the form puts the place in an empty Address field. 10 look-ups per person a minute (in memory).
- Executive offline copy lives in the browser only (`es.offlineDay.v1`); sign-out and the login page delete it. `public/sw.js` caches only `/offline.html`.
- Not in the basic version: web push, train/flight APIs, AI. (Google Routes API, Compute Routes Essentials, is planned for travel times between programmes, with manual km/minutes as the fallback.)

## Commands

`npm run dev` (or `dev:lan` for phones on the same Wi-Fi) · `npm run typecheck` · `npm run lint` · `npm test` · `npm run test:e2e` · `npm run build`
E2E tests use their OWN database `executive_suite_e2e` and their own dev server (port 3100, build folder `.next-e2e`, uploads `.dev/uploads-e2e`, sign-ins `.dev/auth-e2e`; `scripts/e2e-env.mjs`), never the development data people enter by hand. First time `npm run db:e2e:create` (copies the development database), after a migration `npm run db:e2e:migrate`, on a new day `npm run db:e2e:seed`. Tests read `process.env.E2E_BASE_URL`, never a hard-coded port.
Database: `npm run db:setup` (first time) · `db:start` / `db:stop` · `db:migrate` · `db:seed`
