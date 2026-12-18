# Executive Suite — Master Project Plan

> **Living copy:** exported on 10 Dec 2026 (status and language updated 16 Dec 2026) from the Claude Doc "Executive Suite — Master Project Plan" (https://claude.ai/artifact/Qh7FYy4ZjxxHvcZgva482k). Malayalam report page: https://claude.ai/artifact/Uuu6DXCaZn5BCsmJ6KfqBm ([local copy](EXECUTIVE_SUITE_PLAN_MALAYALAM.html)). Companion files: [DATABASE_ERD.md](DATABASE_ERD.md), [API_SPECIFICATION.md](API_SPECIFICATION.md), [SECURITY_PLAN.md](SECURITY_PLAN.md), [IMPLEMENTATION_ROADMAP.md](IMPLEMENTATION_ROADMAP.md), [API_COST_ESTIMATE.md](API_COST_ESTIMATE.md), [EXECUTIVE_SUITE_PAGE_TRACKER.xlsx](EXECUTIVE_SUITE_PAGE_TRACKER.xlsx).


Executive Daily Schedule, Programme Monitoring and Smart Journey Coordination System

Dec 10, 2026 · @Jithu ACSRT L R

## Status on 18 December 2026

The daily work of the app runs: schedule, travel, pickups, tasks, money, reports, Telegram and staff logins. Since 17 December it also runs on a test internet server (HTTPS, the Telegram webhook, encrypted backups every night and every 5 minutes; a restore drill and going back to an earlier minute were both tried there). The office's own server uses the same set-up script. 242 of 259 planned features are done, on 117 pages and sub-pages: every feature of phases 0 to 3, except the traffic-aware Google times (they wait for a decision on the dearer Google tier) and the train and flight status labels, which moved to phase 4 with the status services. The 15 others are phases 4 and 5 (live location, AI). The [Malayalam report](https://claude.ai/artifact/Uuu6DXCaZn5BCsmJ6KfqBm) shows how it works, and the Excel tracker lists every feature.

Sections 1 to 33 are the plan of 10 December. Where the app was built differently, this table is the one to follow.

| Subject | Plan of 10 December | As built |
| --- | --- | --- |
| Language | English only | English and Malayalam, chosen by each person |
| Theme | Light; dark optional later | System, Light or Dark, chosen on each device |
| Roles | Admin, Primary, Backup, Assigned and Accompanying PA, Executive, Viewer | Global Admin (one person), Admin (Lead PA), PA, Executive, Staff. Primary and Backup are set per executive |
| Global Admin | Runs the office | Only System configuration and the audit log; hidden from everybody else (not in lists, history, money or messages, which read "An admin"). The Admin (Lead PA) runs everything else |
| Staff and drivers | Driver details typed on each pickup | One staff list with categories and licences; optional login with permissions set by the Admin (Lead PA); only the Global Admin makes a login work as an Admin |
| Menu | Separate dashboard, calendar and planner | Today, Schedule, Programmes, Travel; Tasks and the rest under More |
| Adding a programme | Full form | Popup with five fields and an instant green, amber or red answer; full form still available |
| Travel time | Google Routes API in Phase 2 | Office's own km or time, planned trips, earlier trips, then distance. Routes API waits for the Google Maps key |
| Tea breaks | Not planned | Set between two programmes and counted in the leave-by time |
| Who goes along | Accompanying PA on each programme | Chosen per day, whole day or part of it, from the PAs and the staff list |
| Confirm the day | Not planned | One tap under the day's list; if the day changes afterwards the app says so and asks again |
| Alerts | Alert cards on each page | One line with a red and an amber icon; details open on a tap |
| Alerts and messages | English | Each person gets them in their own language (English or Malayalam); every form answer from the server too |
| Approvals while away | Not planned | An approver hands the right to approve to a Backup PA for chosen days, and can end it at once |
| Weddings and functions | Not planned | A programme is Official, Wedding, Birthday or Other function (guessed from the title). One the executive missed becomes a task for the Primary PA to send wishes, call or plan a visit |
| Private programmes | Not planned | The Admin chooses per programme: everyone sees it, others see only "Busy" at that time, or others do not see it at all; and who else may see it (that executive's PAs and staff). The executive and the Admins always see it |
| Names in messages | "The executive" | Telegram and notices name the executive with name and designation |
| Notifications | A list of every notice | New, Critical and Earlier (read in the last 30 days); a notice that is opened leaves the list; nothing is deleted |
| Sign out | In Settings | The photo at the top opens a small menu: Profile, Sign out |
| Telegram test | Not planned | Every person can send a test to their linked chat and tap “I got it”, so the office knows the number works |
| Google | On when the key is entered | A switch in System configuration stops every call to Google at once; today's look-ups against the daily limit are shown |
| Staff on Telegram | Messages to the Executive and PAs only | The people who go along get tomorrow's day the evening before, and again when it changes. A driver gets the own trips, with Departed and Arrived buttons. Near the end of a programme both are asked "Is it over?" (Over, +15, +30, +45) |
| Programme status | A dialog | One line on the programme page: the next step, the rest in a popup; cancelling needs a reason |
| Programme form | One long form | Title, place, times and status; contacts, notice and notes open on a tap; English and Malayalam |
| Server interface | REST under `/api/v1` | Server Actions plus a few routes for files, exports, the live check and Telegram. REST waits for the Android app |
| Background jobs | pg-boss | Own worker every minute; each message is claimed once in PostgreSQL |
| Screen components | shadcn/ui | Own components in the same style |
| Money | `numeric(12,2)` | Whole paise, still never floating point |

Still open before daily use outside the office:

- Server, HTTPS and encrypted backups with one restore drill
- Five real days run in parallel by the PA team
- The Telegram messages tried with a real bot and a real phone

## 1. Executive Summary

Executive Suite is a single web application, run mainly by Personal Assistants (PAs), that keeps one Executive's day on track: the programme schedule, the travel between programmes, the pickups at stations and airports, and the live status of each programme. Every important change reaches the Executive in the app and on Telegram.

- **Source of truth:** the ordered programme schedule. Journeys are derived from it (previous venue → next venue), never the other way round.
- **Core of the MVP:** programme monitoring (arrival, completion, extension) and road journeys (own car and PA-arranged car), with conflict detection and Telegram alerts.
- **Secondary:** train and flight segments with pickup coordination; manual entry first, live status APIs only after the need is proven.
- **Architecture:** a modular monolith — one Next.js (TypeScript) codebase that runs as a web process and a background worker process, one PostgreSQL database (Prisma ORM), on one Ubuntu VPS behind Nginx.
- **Safety rules:** the system never silently changes an official programme time or order, and never sends an external message without a human approving it.
- **Cost target:** the MVP runs on a single VPS with free Telegram and free Google Maps links; paid APIs (Routes API, rail, flight, AI) are switched on one at a time when the PA team confirms the need.

## 2. Product Vision and Goals

The vision is a calm, reliable "chief of staff" tool: the PA operates, the Executive glances. The Executive should be able to run a full day from Telegram messages alone.

| Goal | Measure of success |
| --- | --- |
| No surprises for the Executive | Every schedule, journey and pickup change reaches the Executive on app + Telegram within 1 minute |
| Catch impossible schedules early | Any programme pair whose travel time + buffer exceeds the gap is flagged before the day starts |
| PA works from one screen | Today's programmes, next departure, pending confirmations and conflicts visible on one dashboard |
| Pickups never go missing | Driver name, phone, vehicle number and pickup point sent to the Executive the moment the PA marks "Driver Arrived" |
| Trustworthy records | Every status change, extension and approval is time-stamped with who made it (audit log) |
| Ready to grow | The same API serves a future Android/iOS app; AI features plug in without redesign |

Out of scope for the first release: fleet management, ticket booking, driver logins, continuous GPS tracking, and automatic messages to outside organisers.

## 3. Functional Requirements

Requirement IDs are reused in the Excel tracker and the roadmap.

| ID | Requirement | Phase |
| --- | --- | --- |
| FR-01 | PA creates, edits, reorders and cancels programmes (name, date, venue, start, expected end, contacts, notes, assigned and accompanying PA) | MVP |
| FR-02 | Venue library with name, address, coordinates and Google Maps link; duplicate-venue warning | MVP |
| FR-03 | System builds one journey between each pair of consecutive programmes on the same day | MVP |
| FR-04 | Journey holds ordered segments: own car, arranged car, train, flight | MVP (road), P2 (train/flight) |
| FR-05 | Travel duration entered by PA (MVP) or fetched from Google Routes API (P2) | MVP / P2 |
| FR-06 | Conflict check: previous expected end + travel time + buffer vs next start; overlap, missing venue and duplicate checks | MVP |
| FR-07 | Suggested departure time per journey; PA approves any change to official times | MVP |
| FR-08 | Programme status lifecycle (Scheduled → Travel Pending → On the Way → Arrived → In Progress → Extended → Completed / Cancelled / Missed) | MVP |
| FR-09 | Arrival prompt at expected arrival time; completion prompt at expected end time with +15 / +30 / +45 / custom extension | MVP |
| FR-10 | Extension recalculates the next journey and re-runs the conflict check | MVP |
| FR-11 | Pickup arrangement: driver name, phone, vehicle number, pickup location; "Driver Arrived" notifies the Executive | MVP |
| FR-12 | Telegram bot: secure linking, daily schedule, updates, inline-button answers that write to the same database | MVP |
| FR-13 | In-app notification centre with unread count, priorities and read state | MVP |
| FR-14 | Web Push notifications where supported | P2 |
| FR-15 | Train and flight details with manual status; live status via licensed API | P2 / P3 |
| FR-16 | PA tasks with priority, due date, reminders and history | MVP |
| FR-17 | Finance: PA advances, expenses by category, balances, monthly statements, exports | P2 |
| FR-18 | Reports: daily summary, end-of-day report, programme history, expense reports | MVP (daily) / P2 |
| FR-19 | Roles, MFA, audit log, session management | MVP |
| FR-20 | Android app with opt-in live location for an active journey | P4 |
| FR-21 | AI assistant (read-only answers, summaries, drafts needing approval) | P5 |

## 4. User Roles and Permissions

The roles below are the plan; the five roles as built are in the status table at the top. Roles are checked on the server for every request; hiding a button in the browser is never the security control.

| Role | Who | Main abilities |
| --- | --- | --- |
| Admin | Technical owner (may be the lead PA) | Manage users and roles, integrations, backups status, audit log; no default access to finance approvals unless also a PA |
| Primary PA | Main operator | Everything about programmes, journeys, pickups, tasks, notifications; approves schedule changes; sees all finance |
| Backup PA | Second operator | Same operations as Primary PA; approvals only when the Primary PA is unavailable or delegates |
| Assigned PA (per programme) | Any PA named on a programme | Updates that programme's status, journey and pickup |
| Accompanying PA (per programme) | The PA travelling with the Executive | Answers arrival / completion prompts on the spot |
| Executive | The principal | Views own schedule, journeys, pickups, notifications; may optionally mark arrival / completion / extension; cannot see finance or audit log |
| Viewer (optional) | e.g. office staff | Read-only schedule without contacts or finance |

| Action | Admin | Primary PA | Backup PA | Assigned / Accompanying PA | Executive |
| --- | --- | --- | --- | --- | --- |
| Create / edit programme | — | Yes | Yes | Edit own programme | No |
| Approve change to official time / order | — | Yes | If delegated | No | Optional approve |
| Update programme status | — | Yes | Yes | Yes | Optional |
| Mark "Driver Arrived" | — | Yes | Yes | Yes | No |
| View driver phone numbers | — | Yes | Yes | Own programmes | Own pickups |
| Record own advance / expense | — | Yes | Yes | Yes | No |
| View all finance | — | Yes | Read | Own only | No |
| Manage users, MFA reset | Yes | No | No | No | No |
| View audit log | Yes | Yes | No | No | No |

## 5. Complete Feature List

Each row is a major feature; the Excel tracker breaks them down page by page. Cost is only listed where a feature incurs one.

| Feature | What it does / problem solved | Who uses it | How it works and data needed | Phase | Cost |
| --- | --- | --- | --- | --- | --- |
| Programme schedule | Single ordered list of the day's programmes; removes scattered notes and calls | PA (edit), Executive (view) | Programme table linked to Venue, PAs, contacts | MVP | — |
| Venue library | Reusable venues with coordinates; avoids re-typing and wrong locations | PA | Venue table; coordinates pasted from Google Maps (MVP) or Places search (P2) | MVP | P2: Places/Geocoding per lookup |
| Journey planner and conflict check | Flags unreachable programmes before the day | PA | Journey + segments; duration entered or from Routes API; buffer setting | MVP | P2: Routes API per call |
| Programme monitoring | Knows where the day actually stands | PA, Executive | Status events, scheduled prompts from the worker | MVP | — |
| Extension handling | Keeps the rest of the day realistic after an overrun | PA, Executive | Updates expected end, recalculates next journey, raises conflict | MVP | — |
| Pickup coordination | Executive always knows which car and driver to look for | PA → Executive | PickupArrangement record; Driver Arrived event | MVP | — |
| Train / flight segments | Long-distance legs with pickup at the far end | PA | Segment details; manual status, then licensed API | P2 / P3 | API plan (see section 22) |
| Telegram bot | Executive and PAs act without opening the app | All | Bot webhook, linked accounts, inline buttons | MVP | Free |
| Notification centre | One inbox of alerts with read state | All | Notification + delivery tables | MVP | — |
| Web Push | Phone/desktop banner without Telegram | All | Service worker + VAPID keys | P2 | Free |
| Tasks | PA to-dos with reminders | PAs | Task table + reminder jobs | MVP | — |
| Finance | Advances, expenses, balances, statements | PAs | Ledger tables; totals computed in PostgreSQL | P2 | — |
| Reports | Daily schedule, end-of-day summary, history, exports | PAs, Executive | SQL queries, CSV/XLSX/PDF export | MVP / P2 | — |
| Audit log and security | Who changed what, MFA, sessions | Admin, Primary PA | AuditLog table, auth library | MVP | — |
| Android app + live location | Opt-in location during an active journey | Executive, PAs | Expo app, foreground location service | P4 | Developer accounts |
| AI assistant | Natural-language questions, summaries, drafts | PAs, Executive | LLM with read-only tools over the database; pgvector later | P5 | Per-token API cost |

## 6. Real Programme-to-Programme Workflow

The example day is treated as a conflict-detection test: with any realistic programme length, the 11:00 Kollam programme is tight and the 13:00 Vadakara programme cannot be reached by road.

**How the system reads a day**

1. Load the day's programmes for the Executive, ordered by scheduled start.
2. Validate each one: venue present, coordinates present, expected end after start, no overlap with the next programme, no duplicate venue at the same time.
3. For each consecutive pair (A → B) create or refresh one Journey: origin = A's venue, destination = B's venue.
4. Get travel duration: PA-entered value (MVP) or Google Routes API estimate (Phase 2), always stored with its source and time fetched.
5. Compute: required departure = B.start − travel − arrival buffer; slack = required departure − A.expected end.
6. Classify: slack ≥ 0 → OK; slack between −buffer and 0 → Tight (warning); slack < −buffer or travel > gap → Conflict (alert).
7. Create ScheduleConflict records and alert the Primary PA. Nothing in the official schedule changes.
8. The PA chooses a resolution (shorten A, move B, change travel mode, cancel, send representative). The change is saved as a ChangeRequest; only after approval do official times change and notifications go out.

**Worked example** (assumptions: each programme lasts 60 minutes, arrival buffer 15 minutes; road figures are approximate and will be replaced by Routes API values)

| # | Programme | Start | Expected end | Next leg (approx.) | Required departure | Result |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | Cliff House, Varkala, Thiruvananthapuram | 09:00 | 10:00 | Varkala → Neendakara: about 33–38 km, 50–75 min (planned 70 min) | 09:35 | Tight/conflict: departure needed 25 min before programme 1 ends |
| 2 | Neendakara Harbour, Kollam | 11:00 | 12:00 | Neendakara → Vadakara: about 320–370 km, 8–10 h by road | about 02:45–04:45 | Conflict: impossible by road; earliest road arrival is around 20:00–22:00 |
| 3 | Vadakara, Kozhikode | 13:00 | — | — | — | Marked "at risk" until the PA resolves programme 2 → 3 |

The PA sees three suggestions, none applied automatically: shorten programme 1 to 35 minutes; move programme 3 to the evening; or plan a multi-modal leg (e.g. road to Thiruvananthapuram airport + flight to Kozhikode + pickup car), which the PA checks against real flight times.

**Edge cases handled**

- Missing venue or coordinates → journey marked "Needs location", conflict check skipped with a warning.
- Same venue twice in a row → zero-length journey, no travel prompt.
- Overlapping programmes → hard conflict even before travel is considered.
- Programme on another day → no journey across midnight unless the PA links them (overnight travel).
- Programme cancelled → journeys on both sides recomputed; PA confirms the new A → C journey.

## 7. Road Journey Workflow

Road travel is the default segment type and the heart of the MVP.

**A. Executive's own car**

1. The journey is auto-created between two programmes with segment type ROAD\_OWN\_CAR.
2. The PA confirms the departure point (usually the previous venue), departure time and duration; vehicle details are optional.
3. The app builds a Google Maps directions link (free, no API key) that opens navigation on the phone.
4. At departure time − 30 min (configurable) the Executive and accompanying PA receive a departure reminder with the link.
5. When the PA or Executive taps "Started", the journey becomes In Progress and the next programme becomes On the Way.
6. The ETA is the start time + duration (MVP) or a fresh Routes API estimate (Phase 2).

**B. PA-arranged car**

1. The PA selects ROAD\_ARRANGED\_CAR and records driver name, phone, vehicle registration, pickup location and pickup time.
2. The driver has no login; the driver calls the PA on arrival.
3. The PA presses "Driver Arrived" (web or Telegram).
4. The Executive immediately receives, in the app and on Telegram: driver name, tap-to-call phone, vehicle number, exact pickup point with Maps link.
5. Status moves Driver Assigned → Driver Arrived → Executive Picked Up → Completed; each step is time-stamped.

Data needed: origin, destination, departure time, duration and its source, segment type, optional vehicle and driver details.

## 8. Train / Flight / Pickup Workflow

Train and flight are segment types inside the same journey, so a multi-modal trip is one record the Executive can follow end to end.

**Typical chains**

- Own car → railway station → train → pickup car → programme venue
- Own car → airport → flight → pickup car → programme venue
- Long-distance own-car journey (one road segment, longer buffer)

**Train segment data:** train number and name, journey date, origin and destination stations, scheduled departure and arrival, coach/berth, PNR, ticket attachment, live status source.

**Flight segment data:** airline, flight number, date, departure and arrival airports and terminals, scheduled times, booking reference, ticket attachment, live status source.

**Workflow**

1. PA adds the segments in order; the app checks each segment starts after the previous one ends plus a transfer buffer (e.g. 30 min at a station, 90 min before a domestic flight).
2. Station or airport road segment gets its own departure reminder.
3. Status during travel: manually updated by the PA (MVP of this phase), or polled from a licensed API at a capped rate (Phase 3).
4. 30 minutes before expected arrival the Executive and PA get an "Arriving soon" alert with the pickup details.
5. At expected arrival the accompanying or primary PA is asked "Has the Executive arrived at the station/airport?" (Arrived / Not yet / Delayed).
6. The pickup driver calls the PA; the PA presses "Driver Arrived"; the Executive receives the full pickup card.
7. A delay reported by the API or by the PA recalculates every later segment and the next programme's conflict status.

## 9. Programme Status and Extension Workflow

Every status change is a stored event (who, when, from which channel), so the app and Telegram always show the same state.

| Status | Set by | Meaning |
| --- | --- | --- |
| Scheduled | System on creation | Planned, travel not started |
| Travel Pending | Worker at departure reminder | Departure is due soon |
| On the Way | PA / Executive "Started" | Journey to this venue in progress |
| Arrived | Answer to arrival prompt | Executive is at the venue |
| In Progress | PA (optional) or auto at start time after arrival | Programme running |
| Extended | Answer to completion prompt | Running beyond the expected end |
| Completed | Answer to completion prompt | Finished; actual completion time stored |
| Cancelled | PA with approval | Will not happen |
| Missed | PA, or system prompt if no arrival 60 min after start | Executive did not attend |

**Arrival prompt:** at expected arrival, the accompanying PA (else assigned PA, else Primary PA, else Backup PA) gets "Has the Executive arrived?" with Arrived / Not arrived / Delayed. No answer in 10 minutes → repeat to the next person in that chain.

**Completion prompt:** at expected end: "Has the programme finished?" with Completed / +15 min / +30 min / +45 min / Custom. Custom asks for minutes (Telegram ForceReply or a number field in the app). The Executive may answer too; the first valid answer wins and the others' buttons update to show who answered.

**On extension**

1. Expected end moves (the official scheduled end stays on record).
2. The next journey's required departure is recalculated.
3. The conflict check reruns; if the next programme becomes Tight or Conflict, the Primary PA gets a high-priority alert.
4. The system may prepare a draft message to the next programme's contact person; a PA must approve before it is sent or copied.
5. A new completion prompt is scheduled at the new expected end.

## 10. Telegram and Web Notification Architecture

Every alert is created once as a Notification record and then delivered to each channel (in-app, Telegram, Web Push) as separate Delivery records with their own status and retries.

**Pipeline**

1. A domain event happens (programme changed, Driver Arrived, end time reached).
2. The service layer writes the change and a Notification row in the same database transaction ("outbox" pattern), so a notification can never be lost or sent for a change that rolled back.
3. The worker picks up the Notification, works out recipients (by role, programme assignment and preferences) and creates one Delivery per recipient per channel.
4. Each Delivery has an idempotency key (event id + recipient + channel), so a retry never sends a duplicate.
5. Sending: Telegram via the Bot API, Web Push via VAPID, in-app by simply being in the table (the UI polls or uses server-sent events).
6. Failures retry with back-off (e.g. 30 s, 2 min, 10 min, max 5). Telegram 429 responses wait for the given retry time. A permanent failure (user blocked the bot) marks the link inactive and alerts the Primary PA.

**Priorities**

| Priority | Examples | Channels | Sound / vibration |
| --- | --- | --- | --- |
| Critical | Next programme will be missed, Driver Arrived, arrival confirmation overdue | In-app + Telegram + Web Push, ignores quiet hours | Yes where the device allows |
| High | Departure in 30 min, programme end reached, schedule changed | In-app + Telegram + Web Push | Yes where allowed |
| Normal | Programme created, task due today | In-app + Telegram (per preference) | Silent |
| Low | End-of-day summary ready, report exported | In-app only (Telegram digest optional) | Silent |

**Telegram bot design**

- Webhook (HTTPS) protected by Telegram's secret-token header; requests without it are rejected.
- **Account linking:** a logged-in user presses "Link Telegram"; the app creates a one-time code (random, valid 10 minutes, single use) and shows a `t.me/<bot>?start=<code>` link/QR. The bot receives `/start <code>`, matches it, stores the Telegram user id against the account. Unlinked chats get only a generic "please link your account" reply and never schedule data.
- Messages: daily schedule (sent at a set time, e.g. 06:30), change alerts, departure reminders, pickup card, completion question, end-of-day summary.
- Inline buttons carry a short signed token (callback data is limited to 64 bytes) pointing to a server-side action record; the server re-checks the user's role before applying it.
- After an answer, the original message is edited to show the result ("Completed at 10:12 by PA Anu") so stale buttons cannot be pressed twice.
- Custom extension asks for minutes using a forced reply; values outside 5–240 minutes are rejected.
- Sensitive data (driver phone numbers, contacts) is only sent to linked, active, authorised accounts.

**Web notifications**

- In-app notification centre: list, filters, unread badge, mark read/unread, deep link to the item.
- Web Push (Phase 2): service worker + VAPID keys; permission is requested only after the user taps "Enable alerts", never on page load.
- Honest limits: iPhone/iPad receive web push only when the app is added to the Home Screen (iOS 16.4+; declarative web push from iOS 18.4); no browser supports a custom notification sound (the phone's default sound plays) and the vibrate option is deprecated on Android 8+; Android wakes the browser for a push, but phone-maker battery savers can delay it; desktop browsers only receive pushes while the browser process is running; browsers cannot schedule notifications themselves, so every reminder is sent by the server at the due time. For these reasons Telegram stays the dependable backup channel, and critical alerts always go to Telegram too.
- Preferences per user: channels per priority, quiet hours (critical alerts bypass), daily digest time.

## 11. Executive Mobile Experience

The Executive's screen answers four questions at a glance: where am I going next, when do I leave, who is picking me up, and is anything wrong.

- **Home (Today):** a "Next" card at the top (next programme, venue, start time, status, recommended departure, Navigate button); below it the pickup card when a driver is assigned (name, call button, vehicle number, pickup point); then the full day as a vertical timeline with status chips.
- **Programme detail:** time, venue with map link, contact person (tap to call), notes, assigned PA contact, status history.
- **Journey detail:** segments in order (car → train → car), each with times and status; train/flight numbers; tickets if attached.
- **Notifications:** important alerts first, read state.
- **Optional quick actions:** Arrived, Completed, Extend (+15/+30/+45/custom), each asks for confirmation.
- **Design rules:** large text (body at least 16 px), one primary action per card, no finance or admin menus, works in poor network (last loaded schedule cached on the device), fully usable from Telegram alone.

## 12. PA Web Dashboard Experience

The PA dashboard is an operations console: what needs action now sits at the top, the plan of the day below it.

- **Top strip (action queue):** pending arrival confirmations, completion questions, travel conflicts, driver-arrival tasks, unread critical notifications; each with its one-click action.
- **Next up:** next programme and next departure with countdown, required departure time and slack.
- **Today timeline:** all programmes and journeys interleaved, colour-coded status, conflict markers between cards.
- **Side panels:** pending PA tasks, today's pickups, recent activity by other PAs.
- **Fast entry:** "New programme" and "Add journey segment" open as side sheets so the PA never loses the timeline.
- **Multi-PA awareness:** who is assigned/accompanying each programme; who answered each prompt; live refresh when another PA changes something.
- **Mobile PA view:** the same action queue and timeline as a single column with a bottom navigation bar, because the accompanying PA works from a phone. On a tablet the dashboard shows the action queue and timeline side by side in landscape and stacked in portrait.

## 13. AI-generated UI/UX Design Direction

Most use will be on tablets and phones, so every screen is designed mobile-first, then tablet, then desktop, and must work on all three. Screens are designed and built directly in code with Claude Code, using shadcn/ui components and Tailwind CSS tokens; no Figma or other design tool is needed.

**Workflow**

1. Write the design tokens (section 15) into the Tailwind theme and a short `docs/DESIGN_SYSTEM.md` so every generated screen uses the same colours, type and spacing.
2. For each page, Claude Code first produces a clickable HTML prototype (as a private Claude artifact) from the page description in section 14, with realistic Kerala sample data.
3. The PA team reviews it on desktop and phone; feedback is folded into the page description.
4. Claude Code then builds the real page from shadcn/ui primitives (Card, Table, Sheet, Dialog, Tabs, Badge, Command, Calendar) and Lucide icons.
5. Automated checks: Playwright screenshots at 390 px (phone), 820 px and 1180 px (tablet portrait and landscape) and 1440 px (desktop), axe accessibility scan, keyboard-only walkthrough.

**Principles:** premium and minimalist; white and light grey surfaces; charcoal text; red used only for the primary action, the current/next item and critical alerts; simple cards with 1 px borders; vector line icons and simple line illustrations for empty states; no gradients, no photographs of trains or planes, motion limited to 150–200 ms fades and slides (and none when the user prefers reduced motion).

**Accessibility target:** WCAG 2.2 AA — 4.5:1 text contrast, visible focus rings, 44 × 44 px touch targets, status never shown by colour alone (chip text + icon), labels on every form field, screen-reader names on icon buttons.

## 14. Page-by-page Screen Descriptions (Desktop and Mobile)

Desktop uses a left sidebar (240 px) and a content area up to 1280 px; mobile (under 768 px) uses a top bar and a bottom navigation bar with up to 5 items. Every page and sub-page is tracked in the Excel tracker.

| Page | Purpose | Desktop layout | Mobile layout | Primary action |
| --- | --- | --- | --- | --- |
| Login / MFA | Secure sign-in | Centred card, logo, email + password, then 6-digit code | Same card full width | Sign in |
| PA Dashboard | What needs action now | Action queue strip; "Next up" card; today timeline (2/3 width); tasks and pickups panels (1/3) | Action queue, Next up, timeline as one column | Resolve top action |
| Executive Home | The day at a glance | Next card + pickup card left, day timeline right | Next card, pickup card, vertical timeline | Navigate / Call driver |
| Calendar | Plan across days | Day / Week / Month / Agenda views, programmes as blocks with travel gaps shaded | Agenda list with date strip | New programme |
| Programmes | Find and manage programmes | Filter bar + data table (date, time, venue, status, PAs, conflict flag) | Card list grouped by date | New programme |
| Programme detail | Everything about one programme | Header with status and actions; tabs: Overview, Journey, Status timeline, Contacts and notes, Expenses, Activity | Header + stacked sections, sticky action bar | Update status |
| Programme create/edit | Enter or change a programme | Right side sheet with sections; change to official time creates an approval request | Full-screen form, steps | Save / Request approval |
| Smart Travel (Journey Planner) | Check the whole day's travel | Day selector; programme chain with journey cards between; conflict panel with suggestions | Vertical chain, conflict cards expand | Recalculate / Apply suggestion (with approval) |
| Journey details | One journey's segments | Segment timeline (car, train, flight icons) with times, status and documents; map link | Segment cards in order | Add segment / Update status |
| Pickup Coordination | Drivers and pickups today | Board: Upcoming, Driver Assigned, Driver Arrived, Picked Up | Same as list with big "Driver Arrived" buttons | Driver Arrived |
| Venues | Reusable locations | Table + detail drawer with map link and coordinates | List + detail | Add venue |
| Tasks | PA work items | List and board views, filters by PA, priority, due | List with swipe-to-complete | New task |
| Finance | Advances and expenses | Overview tiles (advance, spent, balance per PA); tabs: Advances, Expenses, Statements | Tiles + recent expenses, add-expense button | Add expense |
| Reports | Summaries and exports | Report list; each report with filters, preview and Export (CSV/XLSX/PDF) | Report list, preview, share/export | Export |
| Notifications | Alert inbox | Two-pane: list with filters, detail with linked item | List, tap opens item | Mark all read |
| Settings | Configuration | Left sub-menu: Profile and security, Users and roles, PA defaults, Telegram, Notification rules, Integrations, Travel defaults, Audit log, System health | Sub-menu list → page | Save |
| Live Location (P4) | Executive position during an active journey | Map with last known point, journey route, sharing status and history | Executive: big Start/Stop sharing switch | Stop sharing |
| AI Assistant (P5) | Ask questions in English/Malayalam | Chat panel docked right; answers cite records; drafts need approval | Full-screen chat with voice button | Ask |

**Tablet layouts (768–1279 px)** — the main device for PAs and the Executive, so each page has its own tablet arrangement rather than a stretched phone view.

| Page | Tablet portrait (768–1023 px) | Tablet landscape (1024–1279 px) |
| --- | --- | --- |
| PA Dashboard | Action queue on top, then Next up and timeline in one wide column; tasks/pickups as tabs | Action queue + timeline (left 60%), tasks and pickups (right 40%) |
| Executive Home | Next card and pickup card side by side, timeline below | Cards left, full-day timeline right |
| Calendar | Agenda or 3-day view | Week view |
| Programmes | Card list, two cards per row | Table with key columns; detail opens as a side panel |
| Programme detail | Tabs across the top, sticky action bar at the bottom | List-detail: programme list left, detail right |
| Smart Travel | Vertical chain; conflict panel as a bottom sheet | Chain left, conflict panel right |
| Pickup Coordination | Two columns of the board, swipe between them | All four board columns |
| Finance, Reports, Tasks | Tiles 2 per row, lists full width | Tiles 3–4 per row, list-detail |
| Notifications, Settings | Single list → detail page | Two-pane list + detail |

Navigation: bottom bar on phones; on tablets a collapsible icon rail (portrait) or full sidebar (landscape). Forms open as full-screen sheets on phones and as side sheets on tablets.

## 15. Design System

**Colour tokens**

| Token | Hex | Use |
| --- | --- | --- |
| background | #FFFFFF | Page and cards |
| surface-muted | #F6F7F9 | Page background behind cards, table header |
| border | #E4E6EB | Card and input borders, dividers |
| text-primary (charcoal) | #1F2329 | Headings and body |
| text-secondary | #5C6370 | Labels, meta text |
| accent (red) | #C8102E | Primary button, current item marker, critical alert |
| accent-hover | #A50D25 | Hover/pressed |
| accent-subtle | #FDEDEF | Critical alert background, selected row |
| success | #1E7B4F | Completed, Arrived |
| warning | #A86400 | Tight schedule, Extended |
| info | #2E5C8A | On the Way, informational |
| neutral-chip | #EEF0F3 | Scheduled, Cancelled |

All text colours meet 4.5:1 contrast on white. The dark theme uses the same tokens with other values (built 16 Dec 2026).

**Typography:** Inter; the app interface, Telegram messages and reports are in English or Malayalam, as each person chooses (EN | മ); Malayalam text uses Anek Malayalam; sizes 12 (caption), 14 (table/body small), 16 (body), 18 (card title), 20, 24 (page title), 30 (dashboard figure); weights 400/500/600; tabular numbers for times and money.

**Spacing and shape:** 4 px base scale (4, 8, 12, 16, 24, 32, 48); card padding 16 (mobile) / 24 (desktop); radius 8 px (cards, inputs), 6 px (chips); 1 px borders; one subtle shadow level for overlays only.

**Core components (shadcn/ui):** Button (primary red, secondary outline, ghost), Card, Badge/StatusChip, Table (TanStack Table), Tabs, Sheet, Dialog, Command palette, Calendar/DatePicker, Time input, Toast (Sonner), Form + Zod validation messages, Timeline (custom), JourneySegmentCard (custom), PickupCard (custom), ConflictBanner (custom), EmptyState with line illustration.

**Responsive rules:** mobile-first CSS; breakpoints 640 / 768 / 1024 / 1280 px; under 768 px (phone): bottom navigation, single column, sticky primary action, tables become card lists; 768–1023 px (tablet portrait): icon rail, wide single column or two-up cards, bottom sheets; 1024–1279 px (tablet landscape): sidebar and list-detail two-pane layouts; 1280 px and up (desktop): full sidebar and multi-column dashboards. Touch first on every size: targets at least 44 px, no hover-only actions, works with on-screen keyboard and in both orientations, supports split-screen on tablets, safe-area insets on notched phones, and text zoom to 200%. Tested on Android phones, iPhone, Android tablets and iPad (Chrome, Safari, Edge), plus desktop Chrome, Edge and Firefox.

## 16. Technology Stack with Justification

The stack is one TypeScript codebase on current long-term-supported versions, with versions pinned in a lockfile and patched monthly. Versions were checked on 10 Dec 2026.

| Layer | Choice | Why |
| --- | --- | --- |
| Runtime | Node.js 26 LTS (supported to 30 Apr 2029) | Newest Active LTS; longest support window ([Node releases](https://nodejs.org/en/about/previous-releases)) |
| Web framework | Next.js 16.5.x (App Router) + React 19.3.x | One project for UI and API; server rendering; large ecosystem ([Next.js 16.5](https://nextjs.org/blog/next-16-5)) |
| Language | TypeScript (strict mode) | Catches mistakes before runtime; shared types between UI, API and worker |
| UI | shadcn/ui (CLI 4.x) + Tailwind CSS 4.3 + Lucide icons | Accessible components copied into the project (no lock-in); works well with AI generation ([shadcn changelog](https://ui.shadcn.com/docs/changelog)) |
| Forms and validation | React Hook Form + Zod 4 | Same Zod schema validates in the browser and again on the server |
| Database | PostgreSQL 18 (supported to Nov 2030) | Mature; 19.0 is only weeks old; pgvector 1.0 works on 15+ ([versioning](https://www.postgresql.org/support/versioning/)) |
| ORM | Prisma 7.x with `@prisma/adapter-pg` (pin `^7`) | Type-safe queries and migrations; npm `latest` now points to the Prisma 8 release candidate, which must not be used yet ([release status](https://prisma.io/docs/orm/release-status?view=full)) |
| Authentication | Better Auth 1.7 + 2FA (TOTP) plugin + database rate limiting | Auth.js is now maintenance-only under Better Auth; Better Auth has MFA, roles, DB sessions and a Prisma adapter ([2FA](https://better-auth.com/docs/plugins/2fa), [Auth.js notice](https://better-auth.com/blog/authjs-joins-better-auth)) |
| Background jobs | pg-boss 12.x | Queue stored in PostgreSQL: cron, retries with back-off, singleton keys; no Redis to run ([pg-boss](https://github.com/timgit/pg-boss)) |
| Telegram | grammY 1.48 (Bot API 10.5) | Maintained, typed, webhook support ([grammY](https://grammy.dev)) |
| Web Push | Standard Web Push with VAPID keys (e.g. the `web-push` npm library) | Free; works in Chrome, Edge, Firefox, Safari |
| Tables, dates, exports | TanStack Table; date-fns with time-zone support; ExcelJS (XLSX) and a PDF renderer | Proven libraries; times always converted from UTC to Asia/Kolkata |
| Server | Ubuntu 26.04 LTS (or 24.04 LTS), Nginx, PM2, Let's Encrypt | Simple single-server setup a beginner can operate ([Ubuntu cycle](https://ubuntu.com/about/release-cycle)) |
| Testing | Vitest (unit), Playwright (end-to-end), axe (accessibility) | Fast, TypeScript-native |
| Monitoring | Sentry (free tier) or GlitchTip; UptimeRobot (free); PM2 logs + logrotate | Error alerts and uptime checks at no cost |
| Mobile (later) | Expo (React Native) using `/api/v1` | Same backend; Android first |

**Decisions where research disagreed**

- Auth.js vs Better Auth → Better Auth (Auth.js v5 never left beta and now receives only fixes).
- Prisma 8 vs 7 → Prisma 7 pinned, because Prisma 8 is still a release candidate and Better Auth's adapter does not support it yet.
- PostgreSQL 19 vs 18 → 18; revisit 19 in mid-2027.
- pg-boss vs Graphile Worker → pg-boss, because its singleton keys give simple duplicate protection; Graphile Worker remains a valid alternative.
- Next.js has had frequent critical security releases (51 advisories in 2026, including Server Component remote-code-execution bugs), so the plan budgets a monthly patch day and never relies on `proxy`/middleware alone for authorisation ([React advisory](https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components), [security programme](https://nextjs.org/blog/next-security-release-program)).

## 17. High-level System Architecture

The system is a modular monolith: one codebase, two processes (web and worker), one database. Modules inside the code: `programmes`, `journeys`, `pickups`, `conflicts`, `notifications`, `telegram`, `tasks`, `finance`, `reports`, `users`, `audit`; each owns its tables and exposes service functions.

```mermaid
flowchart TB
  subgraph Clients
    PA["PA web / PWA (tablet, phone, desktop)"]
    EX["Executive web / PWA"]
    TG["Telegram app"]
    MOB["Mobile app (P4)"]
  end
  NGX["Nginx: HTTPS, security headers, rate limits, strips x-middleware headers"]
  subgraph VPS["Ubuntu VPS (PM2 runs two processes)"]
    WEB["Web process (Next.js)<br/>Pages, Server Actions, /api/v1, Telegram webhook<br/>Auth, roles, Zod checks"]
    WRK["Worker process<br/>pg-boss queue + minute sweep<br/>Reminders, prompts, sends, retries"]
    PG[("PostgreSQL 18 + Prisma 7<br/>All app data + job queue tables")]
  end
  subgraph External["External services"]
    TGAPI["Telegram Bot API"]
    PUSH["Web Push services"]
    ROUTES["Google Routes API (P2)"]
    TRANSIT["Rail / flight APIs (P3)"]
    CLAUDE["Claude API (P5)"]
    BAK["Backup storage (B2/R2)"]
  end
  PA --> NGX
  EX --> NGX
  TG --> NGX
  MOB --> NGX
  NGX --> WEB
  WEB <--> PG
  WRK <--> PG
  WRK --> TGAPI & PUSH & ROUTES & TRANSIT & CLAUDE
  PG -. nightly encrypted backup .-> BAK
```

Requests come through Nginx to the web process; anything timed or retryable is handed to the worker through queue tables in PostgreSQL, and only the worker calls outside services. The future Android app and AI assistant reuse the same `/api/v1` and service layer, so no part needs to be rebuilt.

## 18. PostgreSQL Database Schema / ERD

The schema is built around Programme → Journey → JourneySegment → PickupArrangement; every other table hangs off these or off User. Full column lists are in `docs/DATABASE_ERD.md`.

**Conventions:** UUID primary keys; all times stored as `timestamptz` in UTC and shown in Asia/Kolkata; money as `numeric(12,2)`, never floating point; `created_at`, `updated_at`, `created_by`; soft delete (`deleted_at`) on programmes, venues, tasks and finance rows; a `version` column on programmes for optimistic locking so two PAs cannot overwrite each other silently.

```mermaid
erDiagram
  USER ||--o{ PROGRAMME : "assigned / accompanying"
  EXECUTIVE ||--o{ PROGRAMME : has
  VENUE ||--o{ PROGRAMME : "held at"
  PROGRAMME ||--o{ PROGRAMME_STATUS_EVENT : logs
  PROGRAMME ||--o{ CHANGE_REQUEST : "changes need"
  PROGRAMME ||--o| JOURNEY : "arrived by (to)"
  PROGRAMME ||--o| JOURNEY : "left by (from)"
  JOURNEY ||--|{ JOURNEY_SEGMENT : "ordered segments"
  JOURNEY_SEGMENT ||--o| TRAIN_DETAIL : "if TRAIN"
  JOURNEY_SEGMENT ||--o| FLIGHT_DETAIL : "if FLIGHT"
  JOURNEY_SEGMENT ||--o| PICKUP_ARRANGEMENT : "driver for"
  JOURNEY ||--o{ SCHEDULE_CONFLICT : raises
  NOTIFICATION ||--|{ NOTIFICATION_DELIVERY : "sent via"
  USER ||--o{ NOTIFICATION_DELIVERY : receives
  USER ||--o| TELEGRAM_LINK : links
  USER ||--o{ PUSH_SUBSCRIPTION : registers
  USER ||--o{ TASK : "assigned"
  USER ||--o{ ADVANCE : receives
  USER ||--o{ EXPENSE : records
  PROGRAMME ||--o{ EXPENSE : "for"
  JOURNEY ||--o{ EXPENSE : "for"
  USER ||--o{ AUDIT_LOG : acts
```

| Table | Key columns | Phase |
| --- | --- | --- |
| users, sessions, accounts, two\_factor | name, email, phone, role, status, MFA secret (encrypted), session expiry | MVP |
| executives | user\_id, display name, time zone, primary\_pa\_id, backup\_pa\_id (allows more than one Executive later) | MVP |
| venues | name, address, district, lat, lng, google\_place\_id, maps\_url | MVP |
| programmes | executive\_id, title, date, venue\_id, scheduled\_start, scheduled\_end, expected\_end, actual\_arrival\_at, actual\_start\_at, actual\_end\_at, status, assigned\_pa\_id, accompanying\_pa\_id, contact name/phone, notes, version | MVP |
| programme\_status\_events | programme\_id, from/to status, extension\_minutes, actor, channel (web/telegram/system), occurred\_at | MVP |
| change\_requests | programme\_id, requested\_by, proposed changes (JSON), reason, status, decided\_by, decided\_at | MVP |
| journeys | from\_programme\_id, to\_programme\_id, date, required\_departure, suggested\_departure, expected\_arrival, buffer\_minutes, status, conflict\_status | MVP |
| journey\_segments | journey\_id, sequence, type (ROAD\_OWN\_CAR, ROAD\_ARRANGED\_CAR, TRAIN, FLIGHT), origin/destination label + coordinates, planned/actual departure and arrival, duration\_minutes, duration\_source (MANUAL, ROUTES\_API, PROVIDER), distance\_km, status | MVP |
| train\_details / flight\_details | train no/name, PNR, stations, coach/berth / airline, flight no, airports, terminals, booking ref, live status JSON, checked\_at | P2 |
| pickup\_arrangements | segment\_id, driver\_name, driver\_phone (encrypted), vehicle\_number, pickup label + coordinates, pickup\_time, status, driver\_arrived\_at, picked\_up\_at | MVP |
| route\_estimates | origin/destination key, departure time bucket, distance, duration, traffic flag, fetched\_at, expires\_at (cache) | P2 |
| schedule\_conflicts | journey\_id / programme\_id, type (OVERLAP, INSUFFICIENT\_TRAVEL, MISSING\_VENUE, DUPLICATE), severity, slack\_minutes, resolved\_at, resolved\_by | MVP |
| notifications / notification\_deliveries | type, priority, entity, dedupe\_key (unique) / user, channel, status, attempts, last\_error, idempotency\_key (unique), sent\_at, read\_at | MVP |
| notification\_preferences | user, channel, minimum priority, quiet hours | MVP |
| telegram\_links / telegram\_link\_codes / telegram\_actions | telegram user and chat id, active / hashed one-time code, expiry / callback token, action, expiry, used\_at | MVP |
| push\_subscriptions | endpoint, keys, user agent, last\_success\_at | P2 |
| tasks / task\_events | title, assignee, priority, due\_at, status, linked programme / history | MVP |
| advances, expenses, monthly\_statements | PA, amount, date, category, linked programme/journey, receipt / opening, totals, closing, locked | P2 |
| attachments | owner entity, file name, MIME type, size, SHA-256, storage path, scan status | P2 |
| audit\_logs | actor, action, entity, before/after JSON, IP, user agent, time (append-only) | MVP |
| location\_sessions / location\_points | journey, started/stopped, consent record / lat, lng, accuracy, recorded\_at (retention 30 days) | P4 |
| ai\_conversations / ai\_tool\_calls / document\_chunks | user, messages / tool name, inputs, outputs / text, embedding vector (pgvector) | P5 |

Balances are computed with SQL (`SUM` over advances minus expenses per PA per month) and frozen into monthly\_statements when the PA locks a month; carry-forward = previous closing balance.

## 19. API Endpoint Plan

One service layer holds all business rules; Server Actions (for the web UI) and versioned Route Handlers under `/api/v1` (for the Telegram webhook and the future mobile app) are thin wrappers that authenticate, authorise, validate with Zod, then call the service. The full list is in `docs/API_SPECIFICATION.md`.

| Area | Endpoints (Route Handlers) | Roles |
| --- | --- | --- |
| Auth | `/api/auth/*` (library-managed: sign-in, sign-out, MFA, sessions) | All |
| Me | `GET /api/v1/me`, `GET /api/v1/me/today` | All |
| Programmes | `GET/POST /api/v1/programmes`, `GET/PATCH/DELETE /api/v1/programmes/{id}`, `POST /api/v1/programmes/{id}/status`, `POST /api/v1/programmes/{id}/extend` | PA; Executive read + optional status |
| Change requests | `GET/POST /api/v1/change-requests`, `POST /api/v1/change-requests/{id}/approve` \| `/reject` | PA (approve: Primary/delegated) |
| Journeys | `GET /api/v1/days/{date}/journeys`, `POST /api/v1/days/{date}/recalculate`, `GET/PATCH /api/v1/journeys/{id}` | PA; Executive read |
| Segments | `POST /api/v1/journeys/{id}/segments`, `PATCH/DELETE /api/v1/segments/{id}`, `POST /api/v1/segments/{id}/status` | PA |
| Pickups | `PUT /api/v1/segments/{id}/pickup`, `POST /api/v1/pickups/{id}/driver-arrived`, `POST /api/v1/pickups/{id}/picked-up` | PA |
| Conflicts | `GET /api/v1/conflicts?date=`, `POST /api/v1/conflicts/{id}/resolve` | PA |
| Venues | `GET/POST /api/v1/venues`, `PATCH /api/v1/venues/{id}` | PA |
| Tasks | `GET/POST /api/v1/tasks`, `PATCH /api/v1/tasks/{id}` | PA |
| Finance | `GET/POST /api/v1/advances`, `GET/POST /api/v1/expenses`, `GET /api/v1/statements/{pa}/{month}`, `POST .../lock` | PA (own), Primary PA (all) |
| Reports | `GET /api/v1/reports/{type}?from=&to=&format=csv\|xlsx\|pdf` | PA; Executive (own day) |
| Notifications | `GET /api/v1/notifications`, `POST /api/v1/notifications/{id}/read`, `GET/PUT /api/v1/notification-preferences`, `POST/DELETE /api/v1/push-subscriptions` | All |
| Telegram | `POST /api/telegram/webhook` (secret header), `POST /api/v1/telegram/link-code` | Telegram / logged-in user |
| Admin | `GET/POST/PATCH /api/v1/users`, `GET /api/v1/audit-logs`, `GET /api/v1/system/health` | Admin |
| Future | `POST /api/v1/location/sessions`, `POST /api/v1/location/points` (P4); `POST /api/v1/ai/ask` (P5) | Executive / PA |

Rules for every endpoint: session or bearer token required; role and ownership checked in the service (prevents IDOR); Zod schema on input; rate limit per user and IP; JSON errors without stack traces; every mutation writes an audit log entry.

## 20. Notification Scheduler and Background Job Architecture

A separate worker process (same codebase, started by PM2) runs all timed and retryable work, using a PostgreSQL-backed job queue (pg-boss), so no Redis is needed.

**Two mechanisms working together**

1. **Minute sweep (source of truth = database):** a cron job every minute finds anything due — departure reminders, arrival prompts, completion prompts, task reminders — from columns such as `expected_end` and `required_departure`. Because it reads the current data, an extension or edit automatically moves the next prompt; nothing stale fires.
2. **Queue with retries:** each due item becomes a job with a singleton key (e.g. `completion-prompt:{programmeId}:{expectedEnd}`) so it runs once; deliveries retry with back-off.

| Job | Trigger | Does |
| --- | --- | --- |
| daily-schedule | Cron 06:30 IST (configurable) | Sends the day's schedule to the Executive and PAs |
| departure-reminder | Sweep: required departure − 30 min | Reminder with Maps link and pickup details |
| arrival-prompt | Sweep: expected arrival | Asks the responsible PA; escalates after 10 min |
| completion-prompt | Sweep: expected end | Completed / +15 / +30 / +45 / custom |
| conflict-recheck | On any programme or journey change; plus 05:00 daily | Re-runs the conflict engine for the day |
| notification-dispatch | Outbox row created | Fans out to channel deliveries |
| telegram-send / push-send | Delivery created | Sends, records result, retries |
| route-refresh (P2) | Before departure, if stale | Fetches a fresh Routes API estimate (cached) |
| transit-poll (P3) | Every 15 min during an active train/flight | Calls the licensed status API, records delay |
| eod-summary | Cron 21:00 IST | Builds and sends the end-of-day summary |
| housekeeping | Nightly | Expires link codes and callback tokens, prunes old jobs and location points |

All times are computed in UTC and converted to Asia/Kolkata for display. The worker logs every run; a health check alerts the Admin if the sweep has not run for 3 minutes.

## 21. Google Maps and Location Strategy

Phase 1 needs no Google API key at all; Phase 2 adds the Routes API, which at this app's volume should stay inside Google's free monthly caps.

**Phase 1 (MVP) — free**

- Store each venue's coordinates (PA pastes them from Google Maps, or drops a pin) and a Google Place ID when known.
- Build navigation links with Maps URLs, e.g. `https://www.google.com/maps/dir/?api=1&origin=LAT,LNG&destination=LAT,LNG&travelmode=driving&dir_action=navigate`. Google states Maps URLs need no API key and incur no charges; mobile browsers accept up to 3 waypoints ([Maps URLs](https://developers.google.com/maps/documentation/urls/get-started)).
- The PA types the travel duration; the app stores it as `duration_source = MANUAL`.

**Phase 2 — Routes API**

- Use Compute Routes with the default (traffic-unaware) preference for planning → Essentials tier; use TRAFFIC\_AWARE only for the "before departure" refresh → Pro tier ([SKU details](https://developers.google.com/maps/billing-and-pricing/sku-details/routes)).
- India pricing (for accounts billed in India with mostly Indian usage): Essentials $1.50 per 1,000 after 70,000 free per month; Pro $3.00 per 1,000 after 35,000 free ([India pricing](https://developers.google.com/maps/billing-and-pricing/pricing-india)). Global prices are $5 / $10 per 1,000 with 10,000 / 5,000 free ([pricing](https://developers.google.com/maps/billing-and-pricing/pricing)).
- Expected use: about 10 journeys/day × (1 planning + 2 refresh calls) ≈ 900 calls/month → well inside the free caps, so likely ₹0.
- Venue search: Places Autocomplete with session tokens, ending in a Place Details (Essentials) call for coordinates.
- Caching rules: Place IDs can be stored indefinitely; coordinates returned by Google may be cached for up to 30 days; route durations are not cacheable beyond that, so the app keeps them only as the journey's working estimate and refreshes them ([service terms](https://cloud.google.com/maps-platform/terms/maps-service-terms)). Google content must not be shown on a non-Google map.
- Cost controls: billing account required; budgets only alert, so set a daily quota cap per API in Cloud Console; server key restricted by the VPS IP address and to the Routes/Places APIs only ([manage costs](https://developers.google.com/maps/billing-and-pricing/manage-costs), [key security](https://developers.google.com/maps/api-security-best-practices)).

**Phase 4 — live location (Android app, opt-in)**

- Google Maps' consumer Location Sharing has no public API for third-party servers, so the app must collect location itself.
- Executive taps "Share location for this journey"; an in-app disclosure explains what is shared, with whom and for how long; Android then shows the location permission (background location needs a separate trip to Settings on Android 11+) ([background location](https://developer.android.com/develop/sensors-and-location/location/permissions/background)).
- Tracking runs as a foreground service of type `location` with a visible notification (required on Android 14+); it stops automatically when the journey completes and can be stopped at any time ([service types](https://developer.android.com/develop/background-work/services/fgs/service-types)).
- Google Play requires a permissions declaration, a prominent disclosure and a short video for background location ([Play policy](https://support.google.com/googleplay/android-developer/answer/9799150)).
- Built with Expo `expo-location` + TaskManager in a development build (not Expo Go); updates stop if the user force-closes the app ([Expo location](https://docs.expo.dev/versions/latest/sdk/location/)).
- Points sent over HTTPS every 30–60 s, visible only to PAs of that journey, kept 30 days, every view logged.
- Geofence arrival detection only as a hint (100–150 m minimum radius, 2–6 min delay), never as the official "Arrived" status ([geofencing](https://developer.android.com/develop/sensors-and-location/location/geofencing)).
- A web page cannot track location in the background, so the PWA only offers one-off "share my current location".

## 22. Train and Flight API Comparison

There is no official public API for Indian Railways live status or PNR; every rail provider is unofficial, so rail data is labelled "indicative" with a link to the official NTES/IRCTC page. Volume assumption: 20 train or flight journeys a month, polled every 15 minutes for 6 hours = about 480 calls; with ad-hoc lookups up to about 1,400.

**Railways**

| Provider | Live status / PNR | Price | Commercial use | Notes |
| --- | --- | --- | --- | --- |
| Official IRCTC / NTES / CRIS | No developer API | — | — | NTES app/website for manual checks |
| [RailRadar](https://railradar.in/pricing) | Yes / Yes | Developer ₹999 + 18% GST (30,000 calls); Growth ₹2,999 | Paid plans only | Not affiliated with Indian Railways; GPS-crowdsourced positions; free quota stated as 100 or 500 (pages disagree) |
| [indianrailapi.com](https://indianrailapi.com/price) | Yes / Yes | ₹500/month | Not allowed | Excluded |
| RapidAPI "IRCTC1" and scrapers | Varies | Unverified | Unclear | Not recommended |

**Flights**

| Provider | India coverage | Price | Commercial use | Alerts |
| --- | --- | --- | --- | --- |
| [AeroDataBox](https://aerodatabox.com/pricing/) | 91% schedules, 38% live status | Pro $7.50–8/month (5,000 units) | Pro and above | Webhook flight alerts |
| [AviationStack](https://aviationstack.com/pricing) | Worldwide (no India figure) | Basic $49.99/month | Paid plans | No |
| [FlightAware AeroAPI](https://www.flightaware.com/commercial/aeroapi/) | Global | Standard: $100/month minimum | Standard and above | Yes |
| Cirium, OAG | Global, enterprise | Quote only | By contract | Yes |

**Recommendation**

| Tier | Rail | Flight |
| --- | --- | --- |
| Basic (MVP) | Manual entry + NTES link | Manual entry + airline/FlightAware link |
| Professional | RailRadar Developer (about ₹1,179/month incl. GST) | AeroDataBox Pro (about $8/month) with webhooks instead of polling |
| Advanced | RailRadar Growth | FlightAware AeroAPI Standard ($100/month minimum) |

Paid APIs are only switched on after a month of manual use shows the PA team needs them.

## 23. Future AI / RAG / pgvector Plan

AI is a Phase 5 add-on that answers from the database through permission-checked, read-only tools; it never invents travel times or statuses and never changes the schedule itself.

| Feature | How it works | Safety rule |
| --- | --- | --- |
| "Where next?" / schedule questions (English, Malayalam) | LLM calls read-only tools (`getDay`, `getProgramme`, `getJourney`) that run as the asking user | Answers cite records; estimates labelled "estimated" |
| Daily and end-of-day summaries | Worker builds facts from SQL; LLM only words them | Numbers come from SQL, not the model |
| Conflict and delay explanation | Conflict engine output → LLM explains in plain words | No new times invented |
| Draft messages to organisers | LLM drafts; PA edits and approves | Never sent automatically |
| Programme briefing / notes search | RAG over notes and documents with pgvector | Retrieved text treated as data, not instructions |
| Voice queries | Speech-to-text (e.g. Google `ml-IN`) → same tools | Confirm before any action |

**Model and cost:** Claude Haiku 5.5 ($0.10 input / $0.50 output per million tokens) for everyday questions and summaries; Sonnet 5.5 ($2 / $10) for harder explanations. Estimate for 1 summary + 30 questions a day: about $0.60–0.80/month on Haiku or $11–15/month on Sonnet ([pricing](https://platform.claude.com/docs/en/about-claude/pricing)). API data is not used for training by default ([data retention](https://platform.claude.com/docs/en/manage-claude/api-and-data-retention)). Malayalam quality must be tested with real staff before launch.

**pgvector:** add only when document search is actually needed. pgvector 1.0 runs on PostgreSQL 15+, with HNSW indexes; in Prisma 7 the column is `Unsupported("vector(1024)")` written and read with raw SQL ([pgvector](https://github.com/pgvector/pgvector)). Embeddings: Voyage `voyage-4` ($0.06 per million tokens, multilingual) or the open `bge-m3` model run locally; Malayalam retrieval quality to be tested.

**Controls (OWASP Top 10 for LLM Apps 2025):** least-privilege tools, authorisation enforced in code not in the prompt, human approval for any write or message, retrieved content fenced and marked untrusted, output validated before display, every prompt and tool call logged, per-user rate and spend limits ([OWASP LLM Top 10](https://genai.owasp.org/llm-top-10/)).

## 24. Security Threat Model

The most valuable asset is the Executive's real-time whereabouts and contacts; the most likely attack is a stolen PA login. No system can be made 100% vulnerability-free, so every threat below has a preventive control and a way to detect it. The full STRIDE model is in `docs/SECURITY_PLAN.md`.

| Threat | Example | Prevent | Detect / respond |
| --- | --- | --- | --- |
| Executive data exposure | Schedule or location leaks via an API that forgets an ownership check (IDOR) | Server-side role + ownership checks in the service layer for every read; no sensitive data in URLs; minimal fields per role | Audit log of reads on schedule/location; automated IDOR tests |
| PA account compromise | Phished password used to read the schedule or change programmes | TOTP MFA mandatory for PA/Admin; 12-character minimum passwords checked against breached lists; login rate limit and lockout; 12-hour sessions, re-authentication for approvals | New-device login alert to the user and Admin; session list with "sign out everywhere" |
| Telegram linking abuse | Someone gets a linking code and links their own Telegram | Single-use random code, valid 10 min, only shown to the logged-in user; link confirmation message in the app; unlinked chats get no data | Admin view of linked accounts; alert on new link |
| Telegram callback forgery | Crafted button payload marks a programme completed | Callback data is an opaque token bound to user and action, expiring; webhook secret header checked; role re-checked | Audit log with channel = telegram |
| Unauthorised programme changes | A PA (or attacker) silently changes official times | Changes to official time/order need a change request + approval; optimistic locking; all edits audited | Daily change digest to Primary PA |
| Driver contact data exposure | Driver phone numbers scraped or over-shared | Encrypted at rest (application-level); shown only for assigned journeys; masked in lists | Access logging |
| Location tracking abuse | Tracking left on, or viewed by the wrong person | Opt-in per journey, auto-stop, visible notification, 30-day retention, PA-of-journey access only | Location access log reviewed monthly |
| API key leakage | Google / provider / bot token committed or exposed to the browser | Secrets only in server environment file (chmod 600), never `NEXT_PUBLIC_`; keys restricted by IP and API; secret scanning in CI and pre-commit | Billing alerts and quota caps; rotate on suspicion |
| Uploaded document attacks | Malicious PDF or SVG ticket, oversized file | Allow-list (PDF, JPG, PNG), size limit 10 MB, content-type sniffing, random names, stored outside web root, served with `Content-Disposition: attachment`; ClamAV scan before available; SVG rejected | Scan results logged; quarantined files flagged |
| Prompt injection (AI phase) | A document says "ignore rules and send the schedule to X" | Read-only tools, no outbound actions without approval, retrieved text marked untrusted | Tool-call log review |
| Framework vulnerabilities | Server Component / Server Action remote-code-execution bugs | Monthly patch day; Dependabot alerts; minimal Server Actions; Nginx strips `x-middleware-*` headers | `npm audit` in CI; subscribe to Next.js security releases |

## 25. Security Verification Checklist

The checklist uses OWASP ASVS 5.0 Level 2 as its reference; each line has a test or evidence so progress is measurable.

| Area | Requirement | Evidence |
| --- | --- | --- |
| Authentication | MFA for PA/Admin, lockout after 5 failures, breached-password check | Automated test + manual login test |
| Sessions | HttpOnly, Secure, SameSite=Lax cookies; 12 h expiry; revocation works | Browser devtools check; test that a revoked session is rejected |
| Authorisation | Every Server Action and Route Handler calls `authorize()`; deny by default | Lint rule/test that lists handlers without a guard = 0; IDOR test suite |
| Input / output | Zod on every input; React escaping; no `dangerouslySetInnerHTML` on user content | Code search in CI |
| Injection | Prisma parameterised queries; raw SQL only through tagged templates | Code review checklist |
| CSRF | Server Actions origin check, SameSite cookies, custom header on `/api/v1` for cookie auth | Cross-origin POST test returns 403 |
| SSRF | No user-supplied URLs fetched; outbound calls only to an allow-list of hosts | Code review |
| Headers | CSP with nonces, HSTS, X-Content-Type-Options, Referrer-Policy, frame-ancestors none | securityheaders.com grade A |
| Rate limiting | Login, link-code, webhook and API limits (app + Nginx `limit_req`) | Load test shows HTTP 429 |
| Secrets | No secrets in git; `.env` not committed; Gitleaks in CI | CI report |
| Dependencies | Lockfile committed; `npm audit` and Dependabot; monthly patch day | No high/critical open more than 7 days |
| Static analysis | ESLint security rules + CodeQL (or Semgrep) on every pull request | CI report |
| Database | Separate roles: migration owner, app (read/write, no DDL), backup (read-only), reporting (read-only) | `\du` output reviewed |
| Transport | TLS 1.2+ only, HTTPS redirect, PostgreSQL bound to localhost | SSL Labs grade A; port scan shows only 22/80/443 |
| Backups | Encrypted, off-site, restore tested monthly | Restore drill log |
| Logging | Audit log append-only; security events (login, MFA, role change) logged; no secrets or full phone numbers in logs | Log review |
| Errors | Generic error pages; stack traces only in server logs | Manual test |
| Uploads | Type/size checks, malware scan, outside web root | Upload test with EICAR test file |

## 26. Testing Strategy

The conflict engine, status rules and permissions carry the most risk, so they get the most automated tests.

| Level | Tool | What is tested | When |
| --- | --- | --- | --- |
| Unit | Vitest | Conflict engine (the Kerala example as a fixture), time-zone conversions, status transitions, finance totals | Every commit |
| Integration | Vitest + a test PostgreSQL database | Services with real database: programme create → journey built → conflict raised; notification outbox | Every pull request |
| Authorisation | Vitest | Matrix test: every role × every endpoint → expected allow/deny | Every pull request |
| Telegram | grammY test harness with recorded updates | Linking, button callbacks, duplicate-press handling | Every pull request |
| End-to-end | Playwright (phone 390 px, tablet 820 px and 1180 px, desktop 1440 px) | PA creates a day, marks driver arrived, Executive sees pickup card; extension flow | Before each release |
| Accessibility | axe + Playwright | No serious violations on every page | Before each release |
| Security | npm audit, Gitleaks, CodeQL/Semgrep, OWASP ZAP baseline scan | Known vulnerabilities, secrets, common web flaws | CI + monthly |
| Job reliability | Integration tests with a fake clock | Reminders fire once; edited times move prompts; retries stop after max | Every pull request |
| Restore drill | Script | Backup restores into a fresh database and the app starts | Monthly |
| User acceptance | PA team | One real day run in parallel with the current process | End of each phase |

## 27. VPS Configuration and Deployment Plan

One India-region VPS with 2 vCPU, 4 GB RAM and 80 GB SSD is enough for 5–10 users; the recommended host is DigitalOcean Bangalore (BLR1) at $24/month, with Vultr Bangalore ($20) as the budget option. No existing VPS was inspected; the details below are the target setup.

**Server baseline**

1. Ubuntu 26.04 LTS (or 24.04 LTS), automatic security updates (`unattended-upgrades`).
2. Non-root sudo user, SSH keys only, password and root login disabled, SSH rate-limited; fail2ban.
3. Firewall (ufw): allow 22, 80, 443 only; PostgreSQL listens on localhost only.
4. Node.js 26 LTS, PM2 (two apps: `web` and `worker`, restart on crash, start on boot), PM2 log rotation.
5. PostgreSQL 18 from the official PostgreSQL apt repository; separate database roles (owner, app, backup, readonly); `pgvector` installed later only if needed.
6. Nginx: HTTP → HTTPS redirect, Let's Encrypt certificate with automatic renewal (certificate lifetimes are getting shorter, so never a manual renewal), HSTS, gzip/brotli, `limit_req` on login and webhook, request size limits, removal of `x-middleware-*` request headers, static asset caching.
7. ClamAV daemon for upload scanning (Phase 2).
8. Time zone UTC on the server; the app converts to Asia/Kolkata.

**Environments:** local development (Docker PostgreSQL), staging (a small second VPS or the same VPS with a separate database and sub-domain, used before every release), production.

**Deployment (GitHub Actions)**

1. Pull request → CI runs lint, type-check, unit/integration tests, `npm audit`, Gitleaks, CodeQL.
2. Merge to `main` → build once, deploy to staging, run Playwright smoke tests.
3. Manual approval → deploy to production: upload build to a new release folder, run `prisma migrate deploy`, switch the `current` symlink, `pm2 reload` (zero downtime), health check; automatic rollback to the previous folder if the health check fails.
4. Database migrations are backwards-compatible (add first, remove later) so a rollback never needs a schema rollback.

**Monitoring:** UptimeRobot (free) checking `/api/health` every 5 minutes; Sentry or GlitchTip for errors; a worker heartbeat; disk, RAM and certificate-expiry alerts; Telegram alert channel for the Admin.

## 28. Backup and Disaster Recovery Plan

Target: lose at most 24 hours of data in the MVP (later 15 minutes) and be back online within 4 hours.

| Item | How | Frequency | Kept |
| --- | --- | --- | --- |
| Database dump | `pg_dump -Fc` to a local file, then restic (AES-256 encrypted) to Backblaze B2 or Cloudflare R2 | Nightly 02:00 IST | 7 daily, 4 weekly, 6 monthly |
| Point-in-time recovery (Phase 2) | pgBackRest with WAL archiving to the same bucket (encryption on; read the October 2026 pgBackRest encryption notice first) | Continuous | 14 days |
| Uploaded files | restic to the same bucket | Nightly | Same as database |
| Server configuration | Nginx, PM2 and environment templates in the git repo; secrets in a password manager | On change | Git history |
| VPS snapshot | Provider weekly backups | Weekly | 4 |

**Restore drill (monthly):** restore the latest backup into a fresh database on staging, run the app against it, compare row counts, record the time taken. A backup that has never been restored is not counted as a backup.

**Disaster scenarios**

- VPS lost → create a new VPS from the setup script, restore the last backup, point DNS (keep a low DNS TTL of 300 s); target under 4 hours.
- Database corrupted or bad migration → restore to a point before the event (pgBackRest) or the last nightly dump.
- Account compromise → revoke all sessions, rotate secrets and bot token, review audit log, restore data if altered.
- Telegram outage → in-app and Web Push continue; PAs fall back to phone calls for critical items.

## 29. API Cost Comparison — Basic / Professional / Advanced

The Basic tier uses no paid API at all; Professional adds the cheapest commercially licensed live-status APIs; Advanced adds premium flight alerts and a stronger AI model. Prices were checked on 10 Dec 2026 and are in the vendor's currency before tax.

| Service | Basic | Professional | Advanced |
| --- | --- | --- | --- |
| Telegram Bot API | Free | Free | Free |
| Google Maps links | Free (Maps URLs) | Free | Free |
| Google Routes / Places | Not used (manual duration) | Within free caps (70,000 Essentials / 35,000 Pro calls per month on India pricing) → $0 | $0 expected; heavy use $1.50–3.00 per 1,000 |
| Train status | Manual + NTES link | RailRadar Developer ₹999 + GST | RailRadar Growth ₹2,999 + GST |
| Flight status | Manual + airline link | AeroDataBox Pro about $8 | FlightAware AeroAPI Standard, $100 minimum |
| AI (Phase 5) | Not used | Claude Haiku 5.5, about $0.80 | Claude Sonnet 5.5, about $15 |
| Error tracking | Sentry/GlitchTip free | Free | Sentry Team $26 (annual billing) |
| Uptime monitoring | UptimeRobot free | Free | Free |

## 30. Monthly VPS + API Cost Estimate in INR

The MVP costs about ₹3,210 a month; the Professional tier about ₹5,350; the Advanced tier about ₹25,270.

Assumptions: 1 USD = ₹92.41 (RBI/FBIL reference rate, 9 Dec 2026); 18% GST added to foreign services billed to an Indian customer without a GSTIN (a GST-registered business pays it under reverse charge and may claim credit); usage as described in sections 21–23; figures rounded.

| Item | Basic (MVP) | Professional | Advanced |
| --- | --- | --- | --- |
| VPS | DigitalOcean BLR1 2 vCPU/4 GB + weekly backups: $28.80 → ₹3,141 | Same → ₹3,141 | 4 vCPU/8 GB + backups: $57.60 → ₹6,281 |
| Domain (.in, yearly cost spread monthly) | ₹71 | ₹71 | ₹71 |
| Off-site backup (B2/R2, under 10 GB free) | ₹0 | ₹0 | ₹0 (₹50–100 if data grows) |
| Telegram, Maps URLs, monitoring | ₹0 | ₹0 | ₹0 |
| Google Routes / Places | ₹0 | ₹0 (inside free caps) | ₹0–500 (usage-dependent) |
| Train API | ₹0 | ₹1,179 | ₹3,539 |
| Flight API | ₹0 | ₹872 | ₹10,904 |
| AI | ₹0 | ₹87 | ₹1,636 |
| Error tracking | ₹0 | ₹0 | ₹2,835 |
| **Total per month** | **about ₹3,210** | **about ₹5,350** | **about ₹25,270** |

**Cheaper options:** Vultr Bangalore 2 vCPU/4 GB at $20 (≈ ₹2,181 incl. GST) brings Basic to about ₹2,250; Hostinger KVM 2 is ₹779/month but needs 24 months paid upfront and renews at ₹1,199 (GST inclusion unverified).

**Unknown or usage-dependent:** Google API use beyond free caps; RailRadar free-quota wording; exact credits per flight-status call; AI token use for Malayalam; Apple/Google developer account fees for the Phase 4 app (not verified in this research).

## 31. Phase-wise Implementation Roadmap

Phase 1 alone is a usable product: programme monitoring, road journeys, pickups and Telegram. Each later phase starts only after its gate is passed. The task-level breakdown is in `docs/IMPLEMENTATION_ROADMAP.md` and the page-by-page progress is in the Excel tracker.

```mermaid
flowchart TB
  P0["Phase 0 - Foundation (about 2 weeks)<br/>Repo, CI + security checks, design tokens, Better Auth + MFA, roles, VPS, backups"]
  P1["Phase 1 - MVP: programmes, road journeys, Telegram (about 6-8 weeks)<br/>Conflict engine, status prompts, extensions, pickups, tasks, bot, dashboards"]
  P2["Phase 2 - Travel+, Web Push, finance (about 4-6 weeks)<br/>Routes API, train/flight segments, attachments, finance, reports, PITR"]
  P3["Phase 3 - Live train and flight status (about 2-3 weeks)<br/>RailRadar + AeroDataBox adapters, delay propagation"]
  P4["Phase 4 - Android app and live location (about 6-8 weeks)<br/>Expo app, opt-in journey location, PA live map"]
  P5["Phase 5 - AI assistant (about 4-6 weeks)<br/>Read-only Q&A (English/Malayalam), summaries, drafts with approval"]
  P0 -->|"Gate: staging + production live; restore drill passes"| P1
  P1 -->|"Gate: 5 real days run in parallel, no missed alerts"| P2
  P2 -->|"Gate: a month of use proves paid APIs are needed"| P3
  P3 -->|"Gate: Executive consents to location; Play policy reviewed"| P4
  P4 -->|"Gate: AI safety tests pass, approvals enforced"| P5
```

Durations assume one beginner developer working part-time with Claude Code, and will be re-estimated at the end of Phase 0.

## 32. Risks, Open Questions and Assumptions

**Risks**

| Risk | Impact | Mitigation |
| --- | --- | --- |
| Frequent Next.js/React security releases | Exposure if patches lag | Monthly patch day; Dependabot; minimal Server Actions |
| Rail data is unofficial | Wrong delay shown | Label "indicative"; NTES link; PA confirms |
| Web Push unreliable on some phones | Missed banner | Telegram for every critical alert; escalation to next PA |
| Single VPS | Downtime if it fails | Tested restore under 4 hours; uptime alerts |
| Scope creep for a beginner developer | Delays | Strict phase gates; MVP limited to road + monitoring |
| Google India pricing eligibility | Higher Maps cost | Usage far below even global free caps; daily quota caps |
| Telegram not linked or blocked | Executive misses updates | Linking checked at onboarding; blocked bot alerts the Primary PA |
| Sensitive schedule data leak | Safety and reputation | MFA, least privilege, audit log, encryption, data minimisation |

**Assumptions** (each changes the plan if wrong)

- One Executive in the first release (schema already supports more).
- Two to four PAs; one Primary PA at a time.
- All programmes in India, time zone Asia/Kolkata.
- At most about 10 programmes and 10 journeys a day.
- The Executive uses Telegram daily; the app is optional for them.
- No existing VPS, domain or data to migrate (none was found; the project folder was empty).

**Open questions**

- [ ] How many PAs, and who are the Primary and Backup PA?
- [ ] Who approves changes to official times: the Primary PA alone, or the Executive as well?
- [ ] Default arrival buffer and typical programme length (the plan assumes 15 and 60 minutes)?
- [ ] Does the Executive use Android or iPhone (affects Web Push and the Phase 4 app)?
- [ ] Should the Executive always see driver phone numbers, or only after "Driver Arrived"?
- [ ] Finance rules: are receipts mandatory, who approves expenses, and when does the monthly cycle start?
- [ ] Decided 11 Dec 2026: the app is in English and Malayalam, switched with one tap. This replaces the English-only decision of 10 Dec 2026.
- [ ] How long must programme, finance and location records be kept?
- [ ] Is the organisation GST-registered (affects reverse charge on foreign services)?
- [ ] Existing calendars or spreadsheets to import?
- [ ] Preferred VPS provider and an existing domain name?
- [ ] Monthly budget ceiling for APIs?

## 33. Acceptance Criteria for Each Phase

| Phase | Accepted when |
| --- | --- |
| 0 — Foundation | App deployed to staging and production over HTTPS (SSL Labs A); login with MFA works; roles enforced by tests; CI runs lint, tests, audit and secret scan; nightly encrypted backup restored successfully once |
| 1 — MVP | The Kerala example day raises the expected Tight and Conflict alerts; arrival and completion prompts fire within 1 minute of due time on app and Telegram; +15/+30/+45/custom extension updates the next journey and re-runs conflicts; "Driver Arrived" reaches the Executive on Telegram within 1 minute with name, phone, vehicle and pickup point; no duplicate messages in 5 test days; every change visible in the audit log; authorisation matrix tests 100% pass; every MVP page usable at 390, 820, 1180 and 1440 px in both orientations |
| 2 — Travel+ and finance | Routes API durations stored with source and time, monthly usage inside free caps; train/flight segments with pickup chain work end to end; Web Push delivered on Android Chrome and installed iPhone app; finance balances match a hand-checked month exactly; exports open in Excel; uploads scanned |
| 3 — Live status | Delay from provider updates later segments and conflict status within 15 minutes; API calls stay under the plan's monthly quota; data shown as "indicative" with official link |
| 4 — Android and location | Location shared only after explicit opt-in; stops automatically at journey end; only PAs of that journey can view it; access logged; points deleted after 30 days; Play Store review passed |
| 5 — AI | 50-question test set answered only from database facts (0 invented times or statuses); every write or message requires human approval; prompt-injection test documents cause no action; every tool call logged; cost stays within the agreed budget |

## Sources

All checked on 10 Dec 2026: [Node.js releases](https://nodejs.org/en/about/previous-releases) · [Next.js 16.5](https://nextjs.org/blog/next-16-5) · [Next.js security programme](https://nextjs.org/blog/next-security-release-program) · [React RSC advisory](https://react.dev/blog/2025/12/03/critical-security-vulnerability-in-react-server-components) · [Prisma release status](https://prisma.io/docs/orm/release-status?view=full) · [Better Auth 2FA](https://better-auth.com/docs/plugins/2fa) · [PostgreSQL versioning](https://www.postgresql.org/support/versioning/) · [pg-boss](https://github.com/timgit/pg-boss) · [Telegram Bot API](https://core.telegram.org/bots/api) · [Telegram deep linking](https://core.telegram.org/bots/features#deep-linking) · [Telegram limits FAQ](https://core.telegram.org/bots/faq) · [Web Push on iOS](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/) · [Notification display](https://web.dev/articles/push-notifications-display-a-notification) · [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) · [Maps India pricing](https://developers.google.com/maps/billing-and-pricing/pricing-india) · [Maps service terms](https://cloud.google.com/maps-platform/terms/maps-service-terms) · [Android background location](https://developer.android.com/develop/sensors-and-location/location/permissions/background) · [Play location policy](https://support.google.com/googleplay/android-developer/answer/9799150) · [RailRadar pricing](https://railradar.in/pricing) · [AeroDataBox pricing](https://aerodatabox.com/pricing/) · [FlightAware AeroAPI](https://www.flightaware.com/commercial/aeroapi/) · [DigitalOcean pricing](https://www.digitalocean.com/pricing/droplets) · [DigitalOcean India tax](https://docs.digitalocean.com/platform/billing/taxes/ind/) · [Backblaze B2](https://www.backblaze.com/cloud-storage/pricing) · [Claude pricing](https://platform.claude.com/docs/en/about-claude/pricing) · [pgvector](https://github.com/pgvector/pgvector) · [OWASP LLM Top 10](https://genai.owasp.org/llm-top-10/)
