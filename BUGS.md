# Bugs

**Red** = blocks users today · **Yellow** = this week · **Green** = later.
Before starting a feature, say whether a red bug is open. When one is fixed, move it to Fixed with
the date and the test that covers it. No passwords, personal data or attack steps here.

## Red

None known (16 Dec 2026).

## Yellow

- **Telegram bot token** must be entered again in System configuration → Telegram.
- **Local PostgreSQL on Windows can stop accepting connections** after running for a day (log: "could
  not reserve shared memory region", error 487). `npm run db:stop`, then `npm run db:start`. No data
  is lost. On 16 Dec it also stopped by itself after a Ctrl+C or a closed window (`0xC000013A` in
  `.dev/postgres.log`); where that came from is not known. `npm run db:start` brings it back.

## Green

- The Google Maps key can also come from `GOOGLE_MAPS_API_KEY` in the env file. The rule is: keys only
  in System configuration (`src/server/maps-link.ts`).
- Pages not yet moved to the dictionaries are English only, including text in `QuickActionForm`
  pages, delete questions and the venue search.
- `animate-pulse` in `Skeleton` has no reduced-motion variant.
- Malayalam in `text-xs` and `text-[11px]` is hard to read on phones.
- A trip that should have left late in the evening but was not marked by midnight is no longer shown to
  a staff login that sees "today" only (`journeyAllowed`, `src/lib/staff-access.ts`). The office still
  sees it. One that has left stays visible until it arrives.
- An overnight trip that is linked to no programme is listed and checked only on the day it leaves, not
  on the day it arrives (`getDayPlan`). Linking it to the programme shows it on both.
- `npm audit` lists `effect`, which comes in with Prisma's command line tool, not with the running app.
  Wait for a Prisma 7 release that updates it; never `npm audit fix --force`.
- The browser test "asks about a programme whose time has passed" fails between about 12:00 and 13:30
  (and for a while after later demo programmes end): "Needs you" groups older unmarked programmes, as
  designed, and the test's own one lands in the group. It then leaves its programme in the demo day, so
  up to 7 other tests fail too. The test should use its own executive (`tests/e2e/dashboard.spec.ts`).
- The browser test `tests/e2e/live-location.spec.ts` fails when run after about 22:30 IST: the
  programme it makes 90 minutes ahead falls on tomorrow, so it is not on today's page. The app is
  right; the test should make its programme earlier in the day (or on a fixed day).
- Week view: a trip squeezed beside an overlapping programme can be a smaller target than 24px.
- Deletes ask with the browser's own question box, which cannot be shown in the app's style.

## Fixed

- **16 Dec 2026: staff list on a phone, text over the call buttons.** A long licence warning in
  Malayalam ran over Call and WhatsApp. It wraps now. `tests/e2e/staff-row.spec.ts`.
- **16 Dec 2026: Malayalam words could be split in alerts.** The joiners some keyboards type inside a
  word were taken out of titles in notifications and Telegram. `tests/unit/day-gap.test.ts`.
- **16 Dec 2026: "Plan journey" showed another executive's programme.** An id in the address was enough
  to see its place and end time. Only programmes of an executive the person may see are used now.
  `tests/e2e/day-gap.spec.ts`.
- **16 Dec 2026: clash check missed some programmes.** One that started the next morning, and a long one
  still going on when a third programme started, were not reported. Both now count, in the popup, the
  full form and the day's alerts. `tests/e2e/quick-add.spec.ts`, `tests/unit/conflicts.test.ts`.
- **16 Dec 2026: security updates.** `next` 16.5.2 and `nodemailer` 10.6.7.
- **16 Dec 2026: one-tap forms did not lock, and a double tap on "+15 min" counted twice.** Every form
  now locks on the first tap (`LockForm`, `QuickActionForm`, `ActionForm`), and the server extends only
  from the end the page showed. `tests/e2e/staff-limits.spec.ts`.
- **16 Dec 2026: staff logins, found in review before release.** Only the Global Administrator changes
  which executives a staff login works for; a trip is marked as left or arrived only by the driver of
  its first or last leg; an old page no longer replaces a recorded time; names change only through the
  app; sign-in answers the same whether a user name exists or not, and wrong passwords sent at the same
  moment all count towards the lock. `tests/e2e/staff-limits.spec.ts`,
  `tests/unit/staff-access.test.ts`.
