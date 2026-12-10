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
- Store times in UTC; show IST through `src/lib/time.ts`. Store money as integer paise.
- After a mutation: `revalidatePath("/", "layout")`, then `redirect`. Reads of the session or the database must sit under `<Suspense>` (Cache Components).
- The UI text is English only. Design mobile-first (390 px phone, 820/1180 px tablet, 1440 px desktop). Use the components in `src/components/ui.tsx`.
- Do not export helpers from `"use server"` files: every export there becomes an endpoint.
- System configuration (`/settings/system`) is `SYSTEM_ADMINS` only. Secrets go through `sealSecret` (src/lib/secret-box.ts) with SETTINGS_ENCRYPTION_KEY; never return them to the browser or write them to logs or the audit log.
- Sign-in hardening lives in `src/lib/auth.ts` (lockout hooks, reset email, HIBP) and `src/server/security-events.ts`. The 2FA policy (`security.require2fa`) is enforced by `requireUser`/`authorize` (redirect to `/setup-two-step`) and by the auth route (no `/two-factor/disable` for covered roles). Public pages: `/login*`, `/invite/[token]` (token is the only key; stored as SHA-256).
- Email goes through `src/server/mailer.ts` (SMTP from System configuration; dev outbox `.dev/mail/`).
- Never commit `.env`, `.dev/` or credentials. Demo logins live only in `.dev/demo-logins.json`.
- Not in the basic version: Telegram, background worker, web push, train/flight APIs, Google Routes API, AI.

## Commands

`npm run dev` (or `dev:lan` for phones on the same Wi-Fi) · `npm run typecheck` · `npm run lint` · `npm test` · `npm run test:e2e` · `npm run build`
Database: `npm run db:setup` (first time) · `db:start` / `db:stop` · `db:migrate` · `db:seed`
