# Bugs

**Red** = blocks users today · **Yellow** = this week · **Green** = later.
Before starting a feature, say whether a red bug is open. When one is fixed, move it to Fixed with
the date and the test that covers it. No passwords, personal data or attack steps here.

## Red

None known (24 Dec 2026).

## Yellow

- **Local PostgreSQL on Windows can stop accepting connections** after running for a day (log: "could
  not reserve shared memory region", error 487). `npm run db:stop`, then `npm run db:start`. No data
  is lost.
- **Dev log shows "Error: aborted / uncaughtException" (ECONNRESET)** when the proxy refuses a
  forged Server Action to a Global Admin page. The request is refused correctly and nothing is
  written; only the log is noisy. Check again in a production build.

## Green

- `npm audit` reports `mysql2` inside the Prisma 7 CLI (a dev tool; the app uses PostgreSQL and never
  loads it). The only fix offered is Prisma 8, which this project does not use.

## Fixed
