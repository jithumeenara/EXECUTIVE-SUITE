# Pages of v1 and their place in the MP / MLA edition

Approved by the owner on 24 Dec 2026 (phase 3); the Telegram answer-times report stays as a part of the one report. 66 pages in v1 (tag `v1`).
**Keep** = the same page, rebuilt. **Merge** = its work moves to the page named. **Remove** = gone.
Old addresses that are merged redirect to the new home.

| v1 page | Decision | New home |
|---|---|---|
| `/` Today | Keep | ഇന്ന് `/` |
| `/calendar` | Keep | കലണ്ടർ `/calendar` (month with the chosen date's schedule below it, state pictures and the sittings of the member's house, week; day full screen `/calendar/<date>`) |
| `/programmes` | Keep | പരിപാടികൾ `/programmes` |
| `/programmes/new`, `/programmes/[id]/edit` | Keep | the one programme form |
| `/programmes/[id]` | Keep | programme page, full screen; tabs Details, Travel, Promises |
| `/programmes/[id]/brief` | Merge | programme page → Print (one-page brief) |
| `/programmes/requests` | Remove | no approval step; history on the programme |
| `/invitations`, `/invitations/new`, `/invitations/[id]`, `/invitations/[id]/edit` | Merge | പരിപാടികൾ → ക്ഷണങ്ങൾ; an invitation is a programme not decided yet |
| `/travel` | Remove | trips are shown inside the programme and the calendar day |
| `/travel/new`, `/travel/[id]/edit`, `/travel/[id]/segments/new`, `/travel/[id]/segments/[segmentId]/edit` | Merge | sheets on the one trip page |
| `/travel/[id]` | Keep | the one trip page (flight, train, ticket, pickup), opened from the programme |
| `/travel/pickups` | Merge | the trip page and the calendar day |
| `/travel/fleet`, `/travel/fleet/vehicles/new`, `/travel/fleet/vehicles/[id]` | Merge | Settings → ആളുകളും വാഹനങ്ങളും |
| `/tasks`, `/tasks/new`, `/tasks/[id]/edit` | Merge | ചെയ്യാനുള്ളവ `/todo`; items are added on a programme or a work |
| `/venues`, `/venues/new`, `/venues/[id]/edit` | Merge | മാപ്പും സ്ഥലങ്ങളും `/map` (map and list; edit in a sheet) |
| `/reports`, `/reports/day`, `/reports/programmes`, `/reports/travel`, `/reports/answers` | Merge | one റിപ്പോർട്ട് page `/reports` (day sheet, programmes, on time, funds, Telegram answer times; month, year, term; PDF and Excel) |
| `/reports/expenses` | Remove | finance |
| `/finance`, `/finance/mine`, `/finance/print`, `/finance/staff`, `/finance/advances/new`, `/finance/advances/[id]/edit`, `/finance/expenses/new`, `/finance/expenses/[id]/edit` | Remove | finance (tables untouched in v1's database) |
| `/more` | Keep | കൂടുതൽ: the five rows |
| `/notifications` | Merge | ഇന്ന് → tab മറുപടി വേണ്ടത് (DECISIONS.md 6) |
| `/settings` | Keep | സെറ്റിങ്സ് list |
| `/settings/executives`, `/settings/executives/new`, `/settings/executives/[id]/edit` | Merge | one MP / MLA profile (Settings → MP / MLA, കാലാവധി; page പ്രൊഫൈൽ) |
| `/settings/users`, `/settings/users/[id]`, `/settings/staff`, `/settings/staff/new`, `/settings/staff/[id]` | Merge | Settings → ആളുകളും വാഹനങ്ങളും (one list: people with or without a login and a driver's licence; vehicles with their papers) |
| `/settings/people/vehicle/<id>` | New | a vehicle with its papers: insurance, pollution, fitness, tax |
| `/settings/bases` | New | Settings → Home and office (each with its main contact; staff are given an office under People) |
| `/settings/profile` | Keep | `/profile/me`, second tab of പ്രൊഫൈൽ (own name, photo; not for the member's own login, which has the one profile) |
| `/settings/security` | Keep | Settings → സുരക്ഷ (password, two-step sign-in, signed-in devices with sign out) |
| `/settings/telegram` | Keep | Settings → ടെലിഗ്രാം (link own chat, test) |
| `/settings/alerts` | Keep | Settings → അലർട്ടുകൾ: own quiet hours and web push; who receives which alert is Global Admin only |
| `/settings/audit` | Keep | Settings → എല്ലാ മാറ്റങ്ങളും (Global Admin; filters by person, date, type) |
| `/settings/system` | Keep | Settings → സിസ്റ്റം (Global Admin; tokens, keys, backups) |
| `/settings/privacy` | New | Settings (Global Admin; personal data, DECISIONS 50) |
| `/programmes/[id]/history`, `/fund/work/[id]/history` | New | every change of one programme or work (DECISIONS 49) |
| `/login`, `/login/forgot`, `/login/reset`, `/login/two-factor`, `/login/welcome` | Keep | sign-in pages |
| `/setup-two-step` | Keep | two-step sign-in set-up when it is required |
| `/invite/[token]` | Keep | accept an account invitation |

## New pages

ഫണ്ട് `/fund` with category and work pages · പ്രൊഫൈൽ `/profile` · Settings → MP / MLA, കാലാവധി ·
Settings → ഫണ്ടുകൾ, കാറ്റഗറി, ഘട്ടം, ഓഫീസർമാർ, ഇതുവരെ ചെലവായത്, തിരഞ്ഞെടുപ്പ് കാലം, അലർട്ട്
ആർക്കൊക്കെ, സ്വകാര്യത · the first setup page (DECISIONS.md 5).

### Added with update 7 (26 Dec 2026)

| Address | What it is |
|---|---|
| `/tickets/[id]` | one flight or train: ticket, new time, got on, landed, called off, vehicle there (DECISIONS 88, 89) |
| `/ride/[token]` | public, without a login: fill in the driver there, or the driver's own page (DECISIONS 91) |
| `/api/live-place/[id]` | opens the last shared place in Google Maps, after sign-in (DECISIONS 93) |

## API routes

Keep: attachments, audit export, auth, health, live-location, live, programmes/check, telegram
webhook, tickets, user photo. Merge: reports/programmes → the one report's export.
Remove: finance/export, receipts, reports/expenses.

Count: 22 keep · 33 merge · 11 remove = 66 pages.
