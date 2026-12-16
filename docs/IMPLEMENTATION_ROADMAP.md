# Executive Suite — Implementation Roadmap

Companion to [EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md](EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md) §31 and §33. Page-level progress is tracked in [EXECUTIVE_SUITE_PAGE_TRACKER.xlsx](EXECUTIVE_SUITE_PAGE_TRACKER.xlsx).

Durations are estimates for one beginner developer working with Claude Code, re-estimated at the end of Phase 0. **No phase starts before written approval of this plan.** The basic version was approved and built from 10 Dec 2026; see the [status of 16 Dec 2026](EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md#status-on-16-december-2026) and the tracker for what is done.

```mermaid
flowchart LR
  P0[Phase 0<br/>Foundation<br/>~2 wks] --> P1[Phase 1<br/>MVP<br/>~6-8 wks] --> P2[Phase 2<br/>Travel+, Push, Finance<br/>~4-6 wks] --> P3[Phase 3<br/>Live status APIs<br/>~2-3 wks] --> P4[Phase 4<br/>Android + location<br/>~6-8 wks] --> P5[Phase 5<br/>AI assistant<br/>~4-6 wks]
```

## How to work each phase with Claude Code

1. Start a session in **Plan Mode**; point Claude at this file and the relevant master-plan sections.
2. Keep `CLAUDE.md` at the repo root with: stack versions, folder layout, "every Server Action/Route Handler must call `authorize()` and a Zod schema", "times are UTC in DB", "never use Prisma 8 / `prisma@latest`", "UI is English only", "design mobile-first, then tablet, then desktop".
3. **Hooks** (deterministic checks): after edits run `tsc --noEmit` + ESLint; before commit run tests + Gitleaks.
4. **Skills** for repeatable work: "new module" (service + schema + tests), "new page" (shadcn layout + Playwright screenshot), "security review".
5. **Subagents** only for separate research or review tasks (e.g. dependency advisory check before patch day).
6. **MCP:** none required for development. Optional later: a PostgreSQL read-only MCP for local debugging. Each addition is justified first.
7. Update the Excel tracker status at the end of each working day.

## Phase 0 — Foundation (~2 weeks)

| # | Task | Output |
| --- | --- | --- |
| 0.1 | Create GitHub repo structure, branch protection, `CLAUDE.md`, `.editorconfig`, `.gitignore` | Repo ready |
| 0.2 | Next.js 16.5 + TypeScript strict + Tailwind 4 + shadcn/ui init; design tokens (master plan §15) | App shell |
| 0.3 | ESLint, Prettier, Vitest, Playwright, axe; GitHub Actions CI (lint, type, test, audit, Gitleaks, CodeQL) | Green CI |
| 0.4 | PostgreSQL 18 (Docker locally), Prisma 7 with `@prisma/adapter-pg`, base schema: users, executives, audit_logs, app_settings | First migration |
| 0.5 | Better Auth: email/password, 2FA TOTP, DB sessions, rate limiting; roles; `authorize()` guard; route wrapper | Login + MFA |
| 0.6 | Layouts: desktop sidebar, mobile bottom nav; empty pages for every MVP route | Navigation |
| 0.7 | Provision VPS (Ubuntu, Nginx, PM2, Node 26, PostgreSQL 18, ufw, fail2ban, Let's Encrypt) | Staging + production |
| 0.8 | Backups: nightly `pg_dump` + restic to B2/R2; first restore drill | Drill log |
| 0.9 | Deployment pipeline with release folders + health check + rollback | One-click deploy |

**Accepted when:** HTTPS (SSL Labs A), login with MFA, role tests pass, CI green, backup restored once.

## Phase 1 — MVP (~6–8 weeks)

| # | Task | Output |
| --- | --- | --- |
| 1.1 | Venues module (CRUD, duplicate check, Maps URL builder) | Venues page |
| 1.2 | Programmes module (CRUD, official vs expected times, version locking, change requests + approval) | Programmes pages |
| 1.3 | Journey builder (consecutive pairs), segments (road own car / arranged car), manual duration | Journey details |
| 1.4 | Conflict engine (overlap, insufficient travel, missing venue, duplicate) + suggestions; Kerala fixture tests | Smart Travel page |
| 1.5 | Status lifecycle + status events + transition rules | Status timeline |
| 1.6 | Worker process: pg-boss, minute sweep, scheduled_prompts, retries, heartbeat | Worker running under PM2 |
| 1.7 | Notifications: outbox, deliveries, preferences, in-app centre with unread badge | Notifications page |
| 1.8 | Telegram bot (grammY): webhook + secret, linking via deep link, daily schedule, change alerts, departure reminders, pickup card, arrival/completion buttons, custom minutes, message edit after answer | Bot live |
| 1.9 | Pickup coordination board + "Driver Arrived" → Executive card | Pickup page |
| 1.10 | Extension flow: expected end → next journey → conflict → alert → draft (approval) | End-to-end test |
| 1.11 | PA dashboard (action queue, next up, timeline, tasks, pickups) | Dashboard |
| 1.12 | Executive home (mobile-first), programme + journey detail, optional quick actions | Executive app |
| 1.13 | Calendar (day/week/month/agenda) | Calendar |
| 1.14 | Tasks module with reminders | Tasks page |
| 1.15 | Daily schedule + end-of-day summary reports (view + Telegram) | Reports (basic) |
| 1.16 | Settings: profile & security, users & roles, Telegram link, notification preferences, travel defaults, audit log viewer, system health | Settings |
| 1.17 | Parallel run: 5 real days alongside current process | UAT sign-off |

**Accepted when:** see master plan §33, Phase 1 row.

## Phase 2 — Travel+, Web Push, finance (~4–6 weeks)

Routes API (Essentials for planning, Pro for pre-departure refresh, quota caps); Places autocomplete for venues; train and flight segments with manual status and multi-modal chain checks; attachments with ClamAV; Web Push (VAPID, service worker, install prompt guidance for iPhone); finance (advances, expenses, statements, lock + carry-forward, exports); remaining reports (history, expenses, PA activity; CSV/XLSX/PDF); pgBackRest PITR.

## Phase 3 — Live train and flight status (~2–3 weeks)

Provider adapter interface (`TransitStatusProvider`), RailRadar adapter, AeroDataBox adapter (webhooks preferred over polling), capped polling job, delay propagation to later segments and conflicts, "indicative" labels and official links, monthly usage report vs plan quota.

## Phase 4 — Android app and live location (~6–8 weeks)

Expo development build; Better Auth bearer tokens; Today / programme / journey / notifications screens reusing `/api/v1`; push notifications; opt-in journey location (foreground service, prominent disclosure, Play declaration + video); PA live map; access logs; 30-day retention; geofence arrival hints.

## Phase 5 — AI assistant (~4–6 weeks)

Read-only tool layer over services (runs as the asking user); Claude Haiku 5.5 default, Sonnet 5.5 for complex explanations; English answers (Malayalam voice queries optional, tested before enabling); summaries and conflict explanations; drafts with approval; AI logs; spend limits; optional pgvector document search; 50-question factuality test set and prompt-injection test set.

## Definition of done (every task)

- Server-side authorisation + Zod validation on every entry point.
- Unit/integration tests for business rules; Playwright for user-visible flows.
- Works on phone (390 px), tablet portrait and landscape (820 px, 1180 px) and desktop (1440 px); axe has no serious violations.
- All interface text in English (the app is English only).
- Audit log entries for mutations.
- Excel tracker row updated (status, % complete).
