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

# Executive Suite, MP / MLA edition: notes for coding agents

A fresh rebuild (branch `mp-mla`, own folder and database). The old app is tag `v1` on `main` and is
not changed. The brief is `docs/rebuild/REBUILD.md`: it decides behaviour; the prototypes in
`docs/rebuild/prototypes/` decide how screens look (390 px). Work phase by phase (section 17) and
wait for the owner's "yes" after each phase. These notes grow with every phase.

## Stack (pinned)

- Next.js 16.5 App Router with `cacheComponents` + `partialPrefetching`; React 19.3; TypeScript strict; Tailwind CSS 4 (Turbopack loader).
- PostgreSQL 18; Prisma **7** (`prisma-client` generator, output `src/generated/prisma`, `@prisma/adapter-pg`, config in `prisma7.config.ts`). Never install `prisma@latest` (that is the 8.x line).
- Zod 4 for every input. Vitest for unit tests. Playwright + axe are dev-only test tools.

## Rules so far

- The old Finance (staff advances, expenses, balances, month closing, its reports and exports) is
  not part of this app: no menu, page, route, word or table (`tests/unit/no-finance.test.ts`,
  `tests/e2e/phase4-no-finance.spec.ts`). The MP / MLA fund is separate and stays (phase 6). The old
  app's finance tables in its own database are left untouched.
- English is the default language; Malayalam for every word on every screen (EN | മ toggle), Anek Malayalam font.
- Store times in UTC; show IST through `src/lib/time.ts`. Store money as integer paise.
- System configuration values: `src/server/system-settings.ts` (`getSetting`, `getSecret`; secrets sealed by `src/lib/secret-box.ts` with SETTINGS_ENCRYPTION_KEY, never sent to the browser or logs).
- Google Maps link reading: `src/lib/maps-link.ts` (pure) and `src/server/maps-link.ts` (redirects only through `guardedHttp`; Places calls counted per day in `reminder_log` by `src/server/google-maps.ts`). The maps patch from the brief is applied.
- Do not export helpers from `"use server"` files: every export there becomes an endpoint.
- Logins (phase 3): two roles only, `superadmin` (the one Global Admin, index `one_global_admin`) and
  `office` (everybody else; all office logins see the same). Powers in `src/lib/roles.ts`
  (`may(role, power)`; `alerts`, `accounts`, `system`, `history` are Global Admin only). Sign-in by
  user name (Better Auth username plugin, stored as `<name>@office.invalid`, `src/lib/login-name.ts`);
  lockout in `src/server/sign-in-guard.ts` (5 wrong passwords lock a name from that address, 30 lock it
  everywhere; the address is X-Real-IP only, set by Nginx; wrong current passwords on the password
  change count too; counts in memory sit on `globalThis`); sessions are read without the cookie cache;
  a password the Global Admin sets or gives is checked against Have I Been Pwned (`breachedPassword`,
  fails open). Production sends a strict CSP (`next.config.ts`). Only get-session, sign-in/username, its second step (two-factor/verify-totp and verify-backup-code) and sign-out are open
  under `/api/auth` (`src/lib/auth-paths.ts`). Logins are made only by the Global Admin
  (`src/server/accounts.ts`), switched off rather than deleted.
- Pages: `signedIn(Content, power?)` from `src/components/page-boundary.tsx` (Suspense +
  `requireUser`). Actions: `authorize(power?)` first, then Zod, inside `guarded()`; they answer an
  `ActionResult` whose `say` is a key of the `refusals` dictionary (both languages). Forms:
  `ActionForm` / `QuickForm` in `src/components/form.tsx` (lock on the first tap); a form posts what
  it showed (`was` or a version) and a changed value is refused as stale.
- The Global Admin pages (`/settings/alerts`, `/settings/logins`, `/settings/history`, `/settings/system`) are also
  closed in `src/proxy.ts` with a real 404 for everybody else; write its matcher as literal paths.
  The action check is the real gate (`tests/unit/ga-actions.test.ts`).
- Every change writes `audit(tx, actor, channel, entry)` (`src/server/audit.ts`) in the same
  transaction: who (kind, id, name as it was), channel, before and after (`src/lib/changes.ts`).
  `audit_logs` is append-only for `es_app`.
- Never show "MP" or "MLA": say Member of Parliament / Member of Legislative Assembly after the post
  (`houseOf`, `member.titles`; DECISIONS 12, `tests/unit/member-title.test.ts`).
- Telegram and messages address the member as സാർ / Sir or മാഡം / Madam (`member.honorific`, chosen
  in Settings → Member and term; DECISIONS 11); everybody else by name.
- The member: one row in `member` (`src/server/member.ts`; rules in `src/lib/member-input.ts`, term
  lengths and suggestions in `src/lib/term.ts`). Alert recipients: `alert_recipients`, defaults in
  `src/lib/alerts.ts`.
- Travel (phase 5, DECISIONS 14): one `trips` row per programme (driver, vehicle, own km/minutes,
  starting place for the first of a day, Left/Arrived with who and via), `trip_people` (going along),
  `trip_legs` (flight/train, ticket sealed with `FIELD.ticket`, pickup phone with `FIELD.pickupPhone`; page `/programmes/[id]/trip` from `tripPage`, actions `saveLeg`/`removeLeg` post the trip version; `legJourneys` gives them to the clash check; the audit records only that a ticket was given). People and
  vehicles have no login and are switched off, never deleted (Settings → People and vehicles,
  `src/app/(tabs)/settings/people`, phones sealed with `FIELD.personPhone`). Travel time comes
  from the same day plan as the clash check (`src/server/programme-plan.ts`: the office's own
  km/minutes win), shown by `tripView` (`src/server/trips.ts`); rules in `src/lib/trip-rules.ts`;
  actions `saveTrip`, `markTrip`, `undoTripMark` lock the programme row and post the trip version
  (or the step shown). Postponing copies the driver, vehicle and people to the new day.
- Alerts (phase 8, DECISIONS 15): the worker (`npm run worker`, `scripts/worker.ts`, its own process
  next to the web app) runs `runAlertJobs` every minute: `refreshAlerts` (what is true now, pure rules
  in `src/lib/alert-due.ts`), `addDeliveries` (who, `recipientsOf`), `sendAlerts` / `showAnswers`
  (`src/server/alert-send.ts`), `pushAlerts` (`src/server/push.ts`). One row per alert with a unique
  `key`, one delivery per person, claimed before sending. Every answer, app or Telegram, goes through
  `answerAlert` (`src/server/alerts.ts`; the first one counts); marking a trip or moving a file in the
  app settles its alerts in the same transaction (`settleAlerts`). Words: `src/i18n/alert-messages.ts`
  (never in the browser) and `src/lib/alert-text.ts`; everything typed goes through `esc`. Bot:
  `src/server/telegram/` (`handleUpdate`; long polling, no webhook). The worker must not import
  `src/lib/authz.ts` or anything from `next/navigation`: use `src/lib/current-user.ts`.
  Tests: `tests/e2e/telegram.ts` plays Telegram; no test writes to a real chat.
- e2e: `signedInPage` signs each login in once per worker (the app allows 5 sign-ins a minute);
  Next keeps the page left behind hidden in the DOM, so after a navigation use `:visible`. Replayed
  Server Action requests keep the root field `0` last (`tests/e2e/attack-travel.spec.ts`).

## Ports and commands

Development database: its own PostgreSQL cluster in `.dev/pgdata`, port **5434**, database
`executive_suite_mp` (`scripts/dev-db.mjs`; `.env` written by `npm run db:setup` with fresh secrets).
App: `npm run dev` on port **3002**. End-to-end tests: port **3200**, database
`executive_suite_mp2_e2e`. Never touch the old app's database (port 5433) or port 3000.

`npm run dev` · `npm run worker` · `npm run typecheck` · `npm run lint` · `npm test` · `npm run db:start` / `db:stop` ·
`npm run db:migrate` · `npm run db:e2e:create` (once) / `db:e2e:migrate` · `node scripts/e2e-db.mjs npx playwright test`
(the test logins are made in the e2e database only, passwords in `.dev/e2e-logins.json`).

- Google road km (DECISIONS 14): `road_routes` keeps Routes API answers per pair of points
  (`src/lib/road-route.ts` pure, `src/server/road-routes.ts`); `keptRoads` only reads, `askRoadsLater`
  asks through `after()` (never inside a page's answer), counted by `claimMapsCall("route")`; a
  refused key rests 15 minutes. The clash check (`programme-plan.ts`) and `tripView` pass the kept
  answer to `estimateTravel` (`road`; own km/minutes still win). Settings → System
  (`/settings/system`, power `system`, also in `src/proxy.ts`): the server key (sealed), Google
  on/off, calls a day. Free use only: past 90 % of a call's free monthly amount (`monthLimit`)
  `claimMapsCall` refuses until the next month, and the page says so; never paid use. Tests never call
  Google or Have I Been Pwned: `tests/e2e/fake-google.mjs` answers 54.3 km, 85 min, and one breached
  test password.
- Where now and Delhi days (DECISIONS 17): `src/server/where.ts` works it out from marks (rules pure in
  `src/lib/where-now.ts`, states in `where-region.ts` / `state-shapes.ts`, made by
  `scripts/make-state-shapes.mjs`, no outside request). `PageHeader` shows it on every page through
  `WhereSlot`, which never fails the page. Never use a private programme there, and nothing of Delhi for
  a member of the assembly (`showsDelhi`), on the server too (`where-actions.ts`).
- Works on the way (DECISIONS 18): `src/server/on-the-way.ts` (rules pure in `src/lib/on-the-way.ts`),
  straight lines only, never a Google call. `dueOnTheWay` makes the one message of a travel day
  (key `onTheWay:<day>`); private programmes stay out of the way. The lists on the day and programme
  pages are `NearWorks`. `error.tsx` in `(tabs)` and `(full)` shows `PageError`.
- Map (DECISIONS 19): `/map` (`src/server/map-data.ts`, rules pure in `src/lib/map-places.ts`) talks to the
  frame `/api/map-frame` + `public/map-frame.js` by postMessage only. `browserKey()` leaves the server only
  through that route, after `claimMapsCall("map")`. Private programmes never reach either.
- "Use where I am now": `HereButton` writes `withPosition(name, lat, lng)` into a field; the server reads
  it back with `namedSpot` (`src/lib/maps-link.ts`), no Google call.
- Link for the organiser (DECISIONS 20): made on `/programmes/link`, opened at `/add/[token]`, the one public
  page beside `/login`. Rules pure in `src/lib/organiser-link.ts`; `src/server/organiser-links.ts` keeps only
  the SHA-256, counts each try first and uses the link up in the transaction that makes the invitation.
  Never give that page an office query or a clash answer.
- `placeRow(…, forPrivate)`: only a private programme may share a place known only from private ones.

- Reports (phase 12): one page `/reports` (`src/app/(tabs)/reports`): day sheet, programmes, fund, answer times; month, year (April to March), term. PDF = the browser's print of the report view (`print.css` rules in `src/app/report.css`, `PrintBar`); Excel = `/api/reports` (`src/lib/xlsx.ts`, own writer, no package; cells starting = + - @ tab CR get a `'`, `src/lib/report-sheets.ts`; 20 downloads a minute per login). Reads are `src/server/reports.ts`: private programmes are left out in every query and again in the pure sums (`src/lib/report-stats.ts`), no phone, ticket or note is read; fund figures come from `fundOverview` / `allFundsTotals`, never own arithmetic. Query checked by `src/lib/report-params.ts` (Zod).
