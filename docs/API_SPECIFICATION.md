# Executive Suite — API Specification (Plan)

Companion to [EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md](EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md) §19. Plan of 10 Dec 2026 for the REST interface, which waits for the Android app. See the [status of 17 Dec 2026](EXECUTIVE_SUITE_MASTER_PROJECT_PLAN.md#status-on-17-december-2026).

## What is built (18 Dec 2026)

The screens use Next.js Server Actions: `actions.ts` files beside each page (programmes, travel, tasks, money, venues, invitations, notifications, settings, staff, system configuration). Each one checks the role, the executive and the input on the server, and writes the audit log. Only these addresses are Route Handlers:

| Method | Path | Who | What |
| --- | --- | --- | --- |
| GET, POST | `/api/auth/*` | Sign-in | Better Auth; its admin and self-edit paths are closed |
| GET | `/api/live` | Signed in | Tells an open page that something changed |
| GET | `/api/programmes/check` | Office | Does this time fit? Green, amber, red or not known |
| GET | `/api/attachments/[id]` | Who may see the programme | A programme's file |
| GET | `/api/users/[id]/photo` | Signed in, by access | Profile photo |
| GET | `/api/finance/export`, `/api/reports/programmes` | Office | CSV |
| GET | `/api/audit/export` | Global Admin | CSV of the audit log (only the Global Admin, since 17 Dec 2026) |
| POST | `/api/telegram/webhook` | Telegram, secret header | Bot messages and buttons |
| GET | `/api/health` | Monitor | "ok" or "error", nothing else |

## 1. Design rules

1. **One service layer.** Business rules live in `src/modules/<module>/service.ts`. Server Actions (web UI) and Route Handlers (`/api/v1`, Telegram, future mobile app) are thin wrappers.
2. **Every entry point is public.** Server Actions and Route Handlers can be called directly by anyone on the internet. Each one must:
   1. resolve the session (cookie) or bearer token (mobile);
   2. call `authorize(user, action, resource)`: deny by default; role and ownership checks happen here, never only in the UI or in `proxy`/middleware;
   3. validate input with a Zod schema (strings trimmed, length-limited; IDs must be UUIDs; times ISO-8601 with offset);
   4. call the service;
   5. return a typed result or a safe error.
3. **Versioned REST** for non-browser clients: `/api/v1/...`, JSON, `camelCase` fields, ISO-8601 UTC timestamps.
4. **Errors:** `{ "error": { "code": "FORBIDDEN", "message": "Not allowed" } }` with HTTP 400/401/403/404/409/422/429/500. No stack traces, SQL or internal IDs.
5. **Concurrency:** mutable resources return `version`; PATCH requires `If-Match: <version>` (or `version` in the body) → 409 on mismatch.
6. **Idempotency:** POSTs that send messages or change status accept an `Idempotency-Key` header; repeats return the first result.
7. **Rate limits:** default 60 requests/min per user; login 5/min per IP+email; link-code 3/10 min; Telegram webhook 30/s. Nginx `limit_req` in front.
8. **Audit:** every mutation writes `audit_logs` (actor, channel, before/after).
9. **CSRF:** Server Actions rely on Next.js origin checks + SameSite cookies; cookie-authenticated `/api/v1` calls must send `X-Requested-With: es-web`; bearer-token calls are not cookie-based.

## 2. Authentication

| Method | Path | Purpose |
| --- | --- | --- |
| * | `/api/auth/*` | Managed by Better Auth: sign-in (email + password), sign-out, 2FA verify/enable, password reset, session list/revoke |
| GET | `/api/v1/me` | Current user, role, linked channels |
| GET | `/api/v1/me/sessions` | Active sessions; DELETE `/api/v1/me/sessions/{id}` revokes |

Mobile (P4): Better Auth bearer-token flow; tokens stored in the device's secure storage.

## 3. Endpoints

Roles: **A** Admin · **P1** Primary PA · **P2** Backup PA · **PA** any PA (own/assigned scope) · **E** Executive · **V** Viewer.

### Today and calendar

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/me/today` | All | Executive's day: programmes, journeys, pickups, next action (scoped by role) |
| GET | `/api/v1/calendar?from=&to=&view=` | PA, E, V | Programmes + journeys in range |

### Programmes

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/programmes?date=&status=&q=` | PA, E (own), V | List |
| POST | `/api/v1/programmes` | P1, P2, PA | Create (triggers journey rebuild + conflict check) |
| GET | `/api/v1/programmes/{id}` | PA, E, V | Detail incl. contacts (contacts hidden from V) |
| PATCH | `/api/v1/programmes/{id}` | P1, P2, assigned PA | Edit non-official fields directly; official time/order fields → creates a change request |
| DELETE | `/api/v1/programmes/{id}` | P1 | Soft delete (only if never notified; otherwise use Cancel) |
| POST | `/api/v1/programmes/{id}/status` | PA, E (optional) | Body `{ to: "ARRIVED", note? }`; transition rules enforced |
| POST | `/api/v1/programmes/{id}/extend` | PA, E (optional) | Body `{ minutes: 15 \| 30 \| 45 \| 5–240 }` → updates `expectedEnd`, re-checks conflicts |
| POST | `/api/v1/programmes/{id}/cancel` | P1 (via approval) | Creates change request |
| GET | `/api/v1/programmes/{id}/events` | PA, E | Status history |

### Change requests

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/change-requests?status=PENDING` | P1, P2 | Queue |
| POST | `/api/v1/change-requests` | PA | Propose `{ programmeId, changes[], reason }` |
| POST | `/api/v1/change-requests/{id}/approve` | P1 (P2 if delegated), E (optional) | Applies changes in a transaction, notifies |
| POST | `/api/v1/change-requests/{id}/reject` | P1, P2 | With note |

### Journeys, segments, conflicts

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/days/{date}/journeys` | PA, E | Journey chain for the day |
| POST | `/api/v1/days/{date}/recalculate` | PA | Rebuild journeys, refresh durations (P2: Routes API), re-run conflicts |
| GET | `/api/v1/journeys/{id}` | PA, E | Detail with segments, pickups |
| PATCH | `/api/v1/journeys/{id}` | PA | Buffer, planned departure |
| POST | `/api/v1/journeys/{id}/segments` | PA | Add segment `{ type, seq, origin, destination, plannedDeparture, plannedArrival, durationMinutes, train?, flight? }` |
| PATCH | `/api/v1/segments/{id}` | PA | Edit |
| DELETE | `/api/v1/segments/{id}` | PA | Remove |
| POST | `/api/v1/segments/{id}/status` | PA, E (Started only) | `{ to: "IN_PROGRESS" \| "DELAYED" \| "COMPLETED", delayMinutes? }` |
| GET | `/api/v1/conflicts?date=` | PA | Open conflicts with suggestions |
| POST | `/api/v1/conflicts/{id}/resolve` | P1, P2 | Mark resolved with note (a schedule change still goes through change requests) |
| POST | `/api/v1/routes/estimate` (P2) | PA | `{ origin, destination, departureTime, trafficAware }` → cached estimate; server-side key only |

### Pickups

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| PUT | `/api/v1/segments/{id}/pickup` | PA | Create/replace pickup arrangement |
| POST | `/api/v1/pickups/{id}/driver-arrived` | PA | Sets time, sends CRITICAL notification with driver card to Executive (+ accompanying PA) |
| POST | `/api/v1/pickups/{id}/picked-up` | PA, E | Executive picked up |
| GET | `/api/v1/pickups?date=` | PA | Pickup board |

### Venues, tasks

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| GET/POST | `/api/v1/venues` | PA | List/search, create (duplicate check) |
| GET/PATCH/DELETE | `/api/v1/venues/{id}` | PA | Detail, edit, soft delete |
| GET | `/api/v1/places/autocomplete?q=&session=` (P2) | PA | Server proxy to Google Places |
| GET/POST | `/api/v1/tasks` | PA | List (filters: assignee, status, due), create |
| PATCH | `/api/v1/tasks/{id}` | PA (assignee or P1) | Update/complete |

### Finance (P2)

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| GET/POST | `/api/v1/advances` | PA (own), P1 (all) | List/create |
| GET/POST | `/api/v1/expenses` | PA (own), P1 (all) | List/create (receipt via attachments) |
| PATCH | `/api/v1/expenses/{id}` | Owner PA (unlocked months), P1 | Edit / approve / reject |
| GET | `/api/v1/statements/{paId}/{yyyy-mm}` | PA (own), P1 | Computed statement |
| POST | `/api/v1/statements/{paId}/{yyyy-mm}/lock` | P1 | Freeze month; carry forward |

### Reports, notifications, attachments

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| GET | `/api/v1/reports/{type}?from=&to=&format=json\|csv\|xlsx\|pdf` | PA; E (daily, EOD) | Types: `daily-schedule`, `end-of-day`, `programme-history`, `journey-history`, `expenses`, `pa-activity` |
| GET | `/api/v1/notifications?unread=` | All | Inbox |
| POST | `/api/v1/notifications/{id}/read` · `/api/v1/notifications/read-all` | All | Read state |
| GET/PUT | `/api/v1/notification-preferences` | All | Channels, quiet hours |
| POST/DELETE | `/api/v1/push-subscriptions` (P2) | All | Register/unregister Web Push |
| POST | `/api/v1/attachments` (P2) | PA | Multipart upload, ≤ 10 MB, PDF/JPG/PNG; returns `scanStatus: PENDING` |
| GET | `/api/v1/attachments/{id}` | Authorised for owner entity | Download (only when `CLEAN`), `Content-Disposition: attachment` |

### Telegram

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| POST | `/api/v1/telegram/link-code` | Logged-in user | Returns `{ deepLink, expiresAt }` (one-time code, 10 min) |
| DELETE | `/api/v1/telegram/link` | Logged-in user / A | Unlink |
| POST | `/api/telegram/webhook` | Header `X-Telegram-Bot-Api-Secret-Token` must match | Receives updates; `/start <code>` links; callback queries resolve `telegram_actions` token → re-authorise → service call → `answerCallbackQuery` + `editMessageText` |

Bot commands: `/start`, `/today`, `/next`, `/help`, `/unlink`. Unlinked chats only receive a linking instruction.

### Admin

| Method | Path | Roles | Description |
| --- | --- | --- | --- |
| GET/POST | `/api/v1/users` | A | List/invite |
| PATCH | `/api/v1/users/{id}` | A | Role, status, reset MFA (re-auth required) |
| GET | `/api/v1/audit-logs?entity=&actor=&from=&to=` | A, P1 | Search |
| GET/PUT | `/api/v1/settings` | A, P1 | Daily schedule time, EOD time, default buffers |
| GET | `/api/health` | Public (no data) | `{ status: "ok" }` for uptime checks |
| GET | `/api/v1/system/health` | A | Worker heartbeat, queue depth, last backup, certificate expiry |

### Future

| Method | Path | Phase | Description |
| --- | --- | --- | --- |
| POST | `/api/v1/location/sessions` | P4 | Executive starts sharing for a journey (consent version recorded) |
| POST | `/api/v1/location/sessions/{id}/points` | P4 | Batched points from the app |
| POST | `/api/v1/location/sessions/{id}/stop` | P4 | Stop sharing |
| GET | `/api/v1/location/sessions/{id}` | P4 (PA of journey) | Latest point + trail (access logged) |
| POST | `/api/v1/ai/ask` | P5 | Question → answer with cited records; drafts returned for approval, never sent |

## 4. Status transition rules (enforced in the service)

| From | Allowed to |
| --- | --- |
| SCHEDULED | TRAVEL_PENDING, ON_THE_WAY, ARRIVED, CANCELLED*, MISSED |
| TRAVEL_PENDING | ON_THE_WAY, ARRIVED, CANCELLED*, MISSED |
| ON_THE_WAY | ARRIVED, MISSED |
| ARRIVED | IN_PROGRESS, COMPLETED, EXTENDED |
| IN_PROGRESS | EXTENDED, COMPLETED |
| EXTENDED | EXTENDED (again), COMPLETED |
| COMPLETED / CANCELLED / MISSED | (final; corrections only by P1 with audit note) |

\* Cancellation needs an approved change request.

## 5. Example payloads

```json
POST /api/v1/programmes/7b9e.../extend
Idempotency-Key: 0f6c1c3e-...
{ "minutes": 30 }

200 OK
{
  "programme": { "id": "7b9e...", "status": "EXTENDED", "expectedEnd": "2026-12-14T05:00:00Z", "version": 7 },
  "nextJourney": { "id": "c41d...", "requiredDeparture": "2026-12-14T04:35:00Z", "conflictSeverity": "CONFLICT", "slackMinutes": -25 },
  "notificationsQueued": 3
}
```

```json
Telegram callback_data: "a:Q7m2XkP9"   (token → telegram_actions row: COMPLETION_EXTEND_30 for programme 7b9e...)
```
