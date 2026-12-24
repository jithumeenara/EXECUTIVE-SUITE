# Executive Suite: rebuild as an MP / MLA app

This file is the full brief for rebuilding this repository. It collects every decision the owner made while planning. Read all of it before writing code.

Reply to the owner in Malayalam, in short plain sentences.

## What this app is

**An executive programme management app for one MP or MLA.** The day's programmes are the centre: invitation, calendar, travel, people going along, reminders, attending, promises, follow-up. Funds and works are one connected part, not the purpose of the app.

When something must give way, this is the order:

1. Today's programmes and leaving on time
2. Calendar, adding and changing programmes, invitations
3. Travel, driver, vehicle, people going along, Telegram
4. Promises and follow-up
5. Funds and works
6. Map, profile, reports

- ഇന്ന് shows programmes above everything else. Fund matters get at most one short row there.
- A fund alert never pushes a programme alert aside.
- If the work must be shortened, funds wait; programmes do not.

## 0. How to use this folder

| File | What it is |
|---|---|
| `REBUILD.md` | This brief: behaviour, data, rules, order of work |
| `prototypes/app.html` | **Start here.** The whole app connected: bottom bar, ഇന്ന്, കലണ്ടർ, പരിപാടികൾ, ഫണ്ട്, കൂടുതൽ, മാപ്പ്, പ്രൊഫൈൽ |
| `prototypes/calendar.html` | Approved design: calendar, day, programme page, add form, where-now icon |
| `prototypes/fund.html` | The same fund part on its own: funds, works, Telegram alerts, settings |
| `screens/*.png` | Pictures of every prototype screen, light and dark, 390 × 844 at 2x |
| `maps-link-fix.patch` | Tested fix for Google Maps links that open the wrong place |

**What wins when two sources disagree**

1. How a screen looks: the prototype HTML.
2. How something behaves, what is stored, who may do it: this file.
3. Everything else: `AGENTS.md`, `DESIGN.md`, `BUGS.md` in the repository.

Where this brief changes an older rule in `AGENTS.md` or `DESIGN.md` (roles, finance, calendar name, motion), update that file in the same phase, so the two never contradict each other.

**"Exactly the same" means this**

- Open the prototype in a browser at 390 px and use it before building the matching screen. Read its CSS and markup; do not work from the pictures alone.
- Carry over the same colours, sizes, spacing, radii, grid columns, Malayalam words, order of elements and tap behaviour.
- Do not add cards, icons, headings, counters or helper text that the prototype does not have. The owner rejected earlier versions as "bulky" and "crammed".
- Do not ship the prototype HTML itself. Rebuild it as React components with the app's own data, tokens and dictionaries.
- Sample names, amounts and works are invented. Never seed them into a real database.
- After each screen, take a picture at 390 × 844 in light and dark and put it beside the matching file in `screens/`. Fix differences before moving on. Dates and sample data differ; layout must not.

## 1. What must not break

- The current app stays as it is. Tag the current `main` as `v1`, work on a new branch `mp-mla`, and use a separate database. The customer switches only after approving.
- The repository was public when this was written. Ask the owner to make it private before any new work is pushed.
- Never reset, drop, truncate or bulk delete a database. Write a migration with the `create-migration` skill, then stop and show it.
- Commit and push only when the owner asks.
- Keep what already works: programmes, clash check, travel, Telegram, live location, web push, uploads, audit log, two languages, themes, encryption of phone numbers.

## 2. People and permissions

| Who | What they can do |
|---|---|
| Global Admin (`superadmin`) | Everything, plus deciding **who receives which alert**, system settings, tokens, backups, accounts |
| Every other login | One identical view: same menu, same buttons, same permissions. Only the name differs |
| Driver, gunman, others without a login | Telegram only, as today |

- Everyone keeps their own username and password, so one person can be switched off and the audit log stays true.
- Remove the differences between PA, Lead PA, staff and executive. Remove the approval step for changing a confirmed programme; show everyone who changed what instead.
- Role checks sit in more than 100 places. Do not delete them one by one. Bring in one office role through `src/lib/roles.ts`, `src/lib/permissions.ts` and `src/lib/authz.ts`. Someone without a login must still be refused everywhere.
- Hiding a Global Admin control is not enough: refuse it on the server too, and test that.
- One installation serves one MP or one MLA. Nobody picks an executive anywhere.

### Who did what

The owner asked for this explicitly: every add, edit, delete, status change and answer records which login did it.

- Covers programmes, attachments, works, stages, officers, file movements, categories, limits, earlier spending, member and term, alert recipients, settings, accounts, and every Telegram button or typed answer.
- Store: the person, date and time, app or Telegram, what was done, and for an edit the old and new value. Never put phone numbers or secrets in it; write "phone changed".
- Keep the person's **name as it was** on the entry as well as the account link. Today the link becomes empty when an account is deleted and the name is lost. Switch accounts off instead of deleting them.
- A driver or someone else without a login who answers in Telegram has no account: today the entry then has no actor. Record their staff row and name.
- Something the app did by itself is shown as "ആപ്പ്", never as a person.
- Nobody can edit or delete entries, including the Global Admin.
- **On the page:** at the bottom of each programme and work, one quiet line such as "അനിൽ മാറ്റി · 24/12/2026 രാവിലെ 9:40". A tap opens the full history of that item, newest first. Everyone with a login can see it. The names are examples only.
- **All changes:** the existing page under Settings stays for the Global Admin, with filters by person, date and type.
- Test: two logins each change the same programme, and a driver answers in Telegram; all three names appear correctly.

## 3. Menu

Bottom bar on the phone: **ഇന്ന് · കലണ്ടർ · പരിപാടികൾ · ഫണ്ട് · കൂടുതൽ**

Under കൂടുതൽ, only five: പ്രൊഫൈൽ, മാപ്പും സ്ഥലങ്ങളും, ചെയ്യാനുള്ളവ, റിപ്പോർട്ട്, സെറ്റിങ്സ്.

- "Schedule" becomes "Calendar" (കലണ്ടർ). There is no separate "add schedule": a saved programme appears in the calendar by itself.
- The add button reads **പ്രോഗ്രാം ചേർക്കുക** wherever it has words. The prototype's add form says "പരിപാടി ചേർക്കുക"; use "പ്രോഗ്രാം ചേർക്കുക" there.
- The programme list page stays as its own menu item.
- Bar: `app.html`, pictures `app-01` to `app-19`. It shows on the main pages and stays hidden on the full-screen day, programme, invitation and add form. The round add button and any fixed button sit above it. Its labels are 12 px so that all five fit at 360 px.
- In `app.html` the fund part sits in an iframe only to join two prototypes. In the real app it is an ordinary page.

### Pages that go, and where their work moves

The owner wants fewer pages and everything connected. Remove a page only when its work has a new home. Old addresses redirect to it.

| Today | New home |
|---|---|
| Invitations (list, view, new, edit) | A filter in പരിപാടികൾ. An invitation is a programme that is not decided yet |
| Programme change requests | Gone, because the approval step is gone. History on the programme shows changes |
| Travel list, new trip, edit, legs, pickups | Inside the programme and the calendar day. One trip page remains, opened from there. Flight, train and ticket details stay, since an MP needs them |
| Vehicles and fleet | Settings → ആളുകളും വാഹനങ്ങളും |
| Tasks (list, new, edit) | One page, ചെയ്യാനുള്ളവ. Items are added on a programme or work |
| Venues (list, new, edit) | മാപ്പും സ്ഥലങ്ങളും: map and list of the same places. Edit in a sheet |
| Five report pages | One page: day sheet, programmes, funds; month, year, term; PDF and Excel |
| Executives (list, new, edit) | One profile page |
| Users, staff, staff categories | One list: Settings → ആളുകളും വാഹനങ്ങളും |
| All finance pages | Gone (section 4) |

Before removing any page, list the current `page.tsx` files, mark each as keep, merge or remove, and show the owner that list. If a page does something this table misses, ask.

### Everything is connected

One fact is stored once. Other screens read it; they never keep a copy.

| When this happens | These change by themselves |
|---|---|
| Invitation accepted | Programme created with the same details and letter; calendar, ഇന്ന്, travel time, clash check. The invitation keeps a link to it |
| Invitation arrives | The card already shows a clash with an existing programme |
| Programme added at a place with a fund work | The form offers to link them (`app-14`). Both pages then show each other |
| Programme marked attended | Calendar dot, list, green map marker, profile count, report. The page asks "എന്ത് ഉറപ്പ് നൽകി?" |
| Promise written on a programme | Appears in ചെയ്യാനുള്ളവ, on that programme, on its linked work, and on ഇന്ന് when due |
| Programme postponed or moved | New date, reminders, travel, Telegram messages. The link to the work and the open promises move with it |
| File moved on a work | Timeline, alert clock, category and fund figures, map, route message |
| Work finished | Balance corrected; the inauguration opens the programme form with name, place and link already filled |
| Officer or phone changed | Every work with that officer |
| Term date or limit changed | Fund page, profile, reports |
| Place position corrected | Every programme and work there: map, distance, route |

- Every linked name can be tapped, and Back returns to where the person came from.
- Deleting something with links must say what is linked and keep the other side.
- Test each row of this table end to end.

## 4. Finance is removed

Remove the old Finance completely: menu, pages, routes, reports, exports, staff money, month closing, Telegram parts, dictionary words, tests that only test it. Leave its database tables and data untouched. Drop them only after a backup and the owner's written yes.

The new Funds section is not office accounting. It follows government fund works.

## 5. MP / MLA settings

Prototype: `fund.html` → settings icon → "MP / MLA, കാലാവധി". Pictures: `fund-11`, `fund-12`.

| Field | MLA | Lok Sabha MP | Rajya Sabha MP |
|---|---|---|---|
| Name, designation, photo | yes | yes | yes |
| Constituency | Assembly constituency | Lok Sabha constituency | none; state instead |
| Term from, term to | yes | yes | yes |
| Delhi parts of the app | hidden | shown | shown |

- Designation is free text, so Minister or Speaker can be added.
- Term **from** and **to** are real dates and both can be edited. When the start date or post changes, suggest the end: 5 years for MLA and Lok Sabha, 6 years for Rajya Sabha, minus one day.
- Show the length and what is left: "5 വർഷം · 3 വർഷം 5 മാസം ബാക്കി".
- These dates drive every term calculation in section 6.
- This form comes first on a new installation.

## 6. Funds

Prototype: `fund.html`. Structure: **fund → category → work**.

### 6.0 More than one fund

An MP normally has one local area fund. A Kerala MLA has two separate ones: the Special Development Fund and the constituency Asset Development Scheme. So a fund is its own record with a name, yearly amount, term amount, carried balance, own period and own earlier spending. Never add one fund's balance to another when checking a limit.

- With one fund, show no switch. With more, show the fund names above the tabs (`app-15`). The profile shows the total of all.
- A category belongs to one fund. The office can add others, such as CSR money.
- Offer starting names by post, but never fill in an amount. Published figures differ and change; the office enters what its order says.

### 6.1 Limits

- Yearly limit: one amount for each financial year (1 April to 31 March). It may differ from year to year.
- Term limit: one amount for the whole term. If left empty, the app works it out from the yearly limits and says so on the form.
- Either or both may be used. A switch on each fund decides whether an unused yearly balance moves to the next year. Suggest **on** for an MP's fund, because the 2023 central guidelines carry it forward (para 10.4.4). For MLA funds ask the office. The first time, the office types the balance brought from earlier years; later the app works it out.
- Never hard-code a government scheme's amount. The office enters it.

### 6.2 Categories

- Fully custom: healthcare, education, sports or anything else. Add, rename, reorder, remove.
- A category used by a work cannot be removed; say how many works use it. It can be renamed.
- Amount is optional. Without one, its works draw on the overall fund.
- Each category's amount has its own period:
  - every financial year (default)
  - the whole term
  - its own dates, from and to

### 6.3 Money spent before the app was used

An office may start using the app one or two years into the term. Settings → ഫണ്ടുകൾ → the fund → "ഇതുവരെ ചെലവായ തുക" keeps this for each fund, in two ways:

- **മൊത്തം മാത്രം:** one total, and how much of it was in the current financial year.
- **കാറ്റഗറി തിരിച്ച്:** the same two figures for each category, plus "തരം അറിയാത്തത്" for what cannot be split. A category with its own dates also asks how much was spent within those dates.

Rules:

- A part can never be more than its total. Refuse it with a message.
- Tell the person not to include works they will also add to the app, or the money is counted twice. The add-work form has its own "ഇതുവരെ ചെലവായത്" field for a work already in progress.
- Store which financial year the "this year" figure belongs to. When a new year starts it must stop counting towards the new year.
- Changing between the two ways keeps what was typed in the other one.
- It can be corrected later; write every change to the audit log.

### 6.4 The sums

Store money as whole paise. Write these as pure functions with unit tests before building any screen.

```
committed(work)   = work finished ? spent : sanctioned amount
used(period)      = sum of committed(work) for works in the period + earlier spending in the period
spent(period)     = sum of spent(work) for works in the period + earlier spending in the period
still needed      = used - spent                      (ഇനി വേണ്ടത്)
balance           = limit - used                      (ബാക്കി)
```

- Spent money is part of the committed amount. Never subtract it twice.
- A work finished for less gives the difference back to the balance.
- A work belongs to the financial year chosen when it is added (default: the current one). The prototype counts all sample works in the current year; the real app must filter by year, by term and by a category's own dates.
- If earlier spending was given only as one total, category balances cannot include it. Do not guess; show it in the overall figures only.
- Going over a limit warns but never blocks. A negative balance is shown as "പരിധി കടന്നു", "₹1,20,000 കൂടുതൽ", never as a minus figure.
- Indian grouping everywhere: ₹1,00,000. Accept commas while typing.

Test with: a term begun two years ago with only a total; the same by category; a category with its own dates; a work finished under budget; a work over budget; the change of financial year; Rajya Sabha six years.

### 6.4a Official rules worth following

Checked on 24 December 2026. They are starting values in settings, not fixed rules. A revision of the central guidelines was being discussed in January 2026, so ask the office to confirm.

| Rule for an MP's fund | In the app |
|---|---|
| Decision within 45 days of the recommendation | Alert 3 |
| Work done within one year of sanction | Alert 3 |
| No payment within three months of sanction is treated as a delay by the Ministry | New alert, off until switched on |
| Days under the election code of conduct are not counted | Section 6.4b |
| 15% for areas of Scheduled Castes and 7.5% for Scheduled Tribes each year | Optional mark on a work, and one line on the fund page showing what is reached |
| After leaving office, sanctioned works must finish within 18 months | After the term ends, works stay open and visible; adding new ones is refused |
| A joining or leaving year may give half or nothing | The yearly amount can differ for each year |
| Limits for work outside the area and for trusts | Free-text note on the fund. Sources give different figures, so do not build a check |

An MP's official recommendation is made on the eSAKSHI portal. Keep a field for its work number and a link to the portal. Do not try to log in or copy data from it.

### 6.4b Election period

Settings → തിരഞ്ഞെടുപ്പ് കാലം, from and to (`app-16`). During it: one notice on the fund page, no days counted for held files and official time limits, no delay alerts, and a warning when adding a work. Reminders for programmes continue. The app does not decide what is allowed; the office does.

### 6.5 Screens

**ഫണ്ട്:** tabs "ഈ വർഷം" and "കാലാവധി"; one large balance; a thin bar (spent green, still needed yellow); three figures; earlier spending when there is any; works needing attention; categories with their balance. The term tab also shows the term dates and the time left.

**Category:** balance, bar, period, then its works as tinted cards, stuck ones first.

**Work:** name, status, amount, spent, place; a tinted box with who holds the file now and for how many days, with buttons വിളിക്കുക, ദിവസം കൂട്ടുക, മാപ്പ്; the timeline; one fixed button **ഫയൽ നീങ്ങി**.

| Work status | Colour |
|---|---|
| Moving | yellow |
| Finished | green |
| Held longer than its limit | orange |

A work also has: documents (order, estimate, site photos, through the existing upload code), a follow-up date and the person responsible, and a map position from a pasted Google Maps link. Put these below the timeline in the same quiet style.

### 6.6 Stages and officers

- Stages are custom: paper work, tender, sanction and so on. Add, rename, reorder, remove. A stage in use cannot be removed.
- Each stage has its own number of days before an alert (default 6; a tender needs more).
- A category can have its own stage list, and one work can add or skip a stage just for itself.
- A stage may have an expected date and an amount, for payment in instalments.
- Officers: name, designation, office, phone. Phone numbers are encrypted like the app's other numbers and never logged.
- "ഫയൽ നീങ്ങി" records stage, officer, date, spent so far, note, and who recorded it. The file may move to another officer within the same stage. History is never overwritten.
- The day count starts again on every move. Added days lengthen only the current hold.

## 7. Alerts

Prototype: `fund.html` → bell. Pictures: `fund-07` to `fund-10`, recipients in `fund-19`.

| # | Alert | When | Goes to by default | Buttons |
|---|---|---|---|---|
| 1 | File not moving | Held past the stage's days (default 6) | Executive, PA | ഫയൽ നീങ്ങി; 3, 5, 7, 10, 15, 30 days; മറ്റൊരു സമയം |
| 2 | Still not moved | Added days are over too: PA first, executive the next day | Executive, PA | ഞാൻ വിളിക്കാം; PA നോക്കട്ടെ; 1, 3, 7 days; മറ്റൊരു സമയം |
| 3 | Last date near | Tender or completion date, 3 days before | PA | വർക്ക് കാണുക; 1, 2 days; മറ്റൊരു സമയം |
| 4 | Fund 80% used, or limit crossed | Once for each | Executive, PA | ഫണ്ട് കാണുക |
| 5 | Year ending with money left | From 100 days before 31 March, at most once a month | Executive, PA | വർക്ക് ചേർക്കുക; 7, 15, 30 days; മറ്റൊരു സമയം |
| 6 | Work finished | On the final stage | Executive, PA | ചേർക്കുക (opens the programme form for an inauguration); വേണ്ട; 1, 3, 7 days; മറ്റൊരു സമയം |
| 7 | Weekly report | Monday 08:00 IST | Executive, PA | എല്ലാം കാണുക |
| 8 | Work on the way | See section 8 | Executive, PA | വർക്ക് കാണുക |
| 9 | Left yet? (പുറപ്പെട്ടോ?) | Before departure, with the existing lead time | Executive, PA, those going along, driver | പുറപ്പെട്ടു; 5, 10, 15, 20, 30 minutes, 1 hour; മറ്റൊരു സമയം |

**A second way to deliver.** India is bringing in SIM checks for messaging apps in steps, so a Telegram account may stop working on some phones. Alerts 1, 3 and 9 also go as the app's own web push, and always appear on ഇന്ന്. If Telegram refuses a message, show the Global Admin which person is not reached.

Also remind the person responsible on a work's follow-up date, and the evening before a promise is due. For an MP's fund, count 45 days from recommendation to a decision and one year from sanction to completion; both numbers can be edited in settings. For an MLA the office enters its own periods.

**Who receives what** is decided only by the Global Admin, for each alert, with four switches: എക്സിക്യൂട്ടീവ്, PA, കൂടെയുള്ളവർ, ഡ്രൈവർ. Since every office login has the same permissions, "Executive" and "PA" here are labels on the person for delivery only; they give no extra rights.

**Buttons in Telegram**

- First row: the main answer. Next rows: quick times, three in a row. Last row: മറ്റൊരു സമയം.
- **മറ്റൊരു സമയം:** the bot asks "എത്ര മിനിറ്റ് കൂടി വേണം?" or "എത്ര ദിവസം കൂടി വേണം?", the person types and sends, and the bot confirms with the exact time or date. Use a forced reply and keep the open question in the database with an expiry, so a worker restart does not lose it.
- Accept "25", "1 മണിക്കൂർ", "1 മണിക്കൂർ 20 മിനിറ്റ്", "2 ആഴ്ച" and Malayalam digits. Anything unclear: ask again, change nothing. Limits: 1 to 720 minutes, 1 to 365 days.
- One answer is enough. The first press counts; everyone else's message changes to show who answered and what. A second press or a Telegram retry does nothing.
- "Late by 15 minutes" on alert 9 tells the others and asks again after that time. It never changes the programme's official time.
- Check on the server that the person pressing was sent that alert and is still allowed. Callback data is limited to 64 bytes: send a short id, never the content.
- Staff without a login get buttons only for the alerts sent to them.

**Keeping it quiet:** alerts 1, 3, 4 and 9 go at once. The rest join the one morning message where possible. Respect the existing quiet hours, except for alert 9. The same alerts also appear on the ഇന്ന് page.

## 8. Works near the route

- When a programme is being added and its place is known, show fund works near it at once, with their stage.
- On the morning of a travel day, one message: works within the set distance of today's places or along the way, nearest first, with amount, stage, spent, and who holds the file.
- With Telegram live location on, also send when the MP or MLA comes within the distance.
- Distance is a setting; default **50 km**.
- One message for works that come together. Each work at most once a day. A setting decides whether finished works are included.
- The straight-line distance to the day's places is enough for the first version. Use a real route only if the Routes API is already set up; do not call it on every location update.
- A closed web app cannot read the phone's position. Live location now stops after 12 hours or when the day's trips end: keep the 12 hours, remove the stop at the end of trips. An Android app may come later; do not build it now.

## 9. Kerala / Delhi icon

Prototype: `calendar.html`, top right. Picture: `cal-02`.

| Where | Icon | Words |
|---|---|---|
| Delhi (MP only) | Parliament building | നിലവിൽ പാർലമെന്റിലാണ് |
| Kerala | Kathakali face | നിലവിൽ കേരളത്തിലാണ് |
| Elsewhere | Map pin | The state's name |
| Unknown | Faded pin | Last known place and time |

- It sits at the top of every page after sign-in. There is no separate "Locate" section: a tap opens a sheet with the place, when it was known, the next programme and nearby works.
- Say "Parliament" only when the position or the programme is really there; elsewhere in Delhi say "നിലവിൽ ഡൽഹിയിലാണ്".
- Source: live location, else recorded trips and programmes. One tap corrects it.
- Never show it before sign-in. The prototype's button "മാതൃകയിൽ ഡൽഹി കാണുക" is only for the demo; leave it out.
- Use the two drawings in the prototype. They were made for this app.
- In the calendar, a small Parliament mark on Delhi days, worked out from that day's places. A day without programmes can be marked by hand, and several days at once for a Parliament session.
- For an MLA, nothing about Delhi appears anywhere.

## 10. Calendar

Prototype: `calendar.html`. Pictures: `cal-01`, `cal-03`, `cal-04`. The owner approved this design as it is.

**Month** opens first. Small dates; a soft circle and bold number on days with programmes; at most 3 dots; today in a red circle; the next programme below. Swipe or arrows change the month.

**Week** has the same seven dates fixed on top, then one card for each day with programmes: day name, count, and lines of time, name, status sign and arrow. The time has the status colour. Up to 4 lines; if there are more, 3 lines and "+2 കൂടി കാണുക". Long names wrap.

**Day** opens full screen on tapping a date. Date as DD/MM/YYYY on top, weekday below. A timeline on the left: the time, and directly under it രാവിലെ / ഉച്ച / വൈകിട്ട് / രാത്രി, with no sun or moon icon. A dot in the status colour, then a tinted card with name, place, status, and an arrow on the right only. Swipe right to left for the next day; arrows do the same.

| Status | Colour | Sign | Dot in month |
|---|---|---|---|
| നടക്കാനുള്ളത് (upcoming) | yellow | clock | yes |
| കഴിഞ്ഞു (attended) | green | tick | yes |
| മാർക്ക് ചെയ്യണം (over, not marked) | orange | exclamation mark | yes |
| പങ്കെടുത്തില്ല / റദ്ദാക്കി (not attended / cancelled) | red | cross | yes |
| മാറ്റിവെച്ചു (postponed) | violet | arrow and new date | **no** |

- "Not attended" is a new status. Postponing asks for the new date and creates the upcoming programme there; the old day keeps the violet card.
- Use the same tinted cards on the programme list page and on ഇന്ന്.
- Always show the sign with the colour.

## 11. Programmes

**Form, in this order** (picture `cal-07`): type (ഔദ്യോഗികം, കല്യാണം, ജന്മദിനം, ചടങ്ങ്), name, date, start, end, place, contact name, contact number, description, attachment (file or camera).

- Only type, name, date and times are required. The place is needed for the icon, travel time and nearby works, so ask for it but do not block.
- Keep the clash check and its message as it is now.
- Place accepts a name or a Google Maps link.

**Invitations** (`app-11`): in പരിപാടികൾ under ക്ഷണങ്ങൾ, with who invited, date, place, clash, and two answers: സ്വീകരിക്കുക, പറ്റില്ല. "പറ്റില്ല" prepares a polite reply for the office to send; the app never sends it by itself. Keep refused ones, so the office knows it when the same people ask again.

**Promises** (`app-12`): on every programme, one line and a date. What an elected member promises at a function is the thing most easily lost.

**Travel** (`app-18`, `app-19`) is part of the programme page, right after the place:

- When to leave, distance and time, driver and vehicle, who goes along; "മാറ്റുക" opens one sheet for all of them.
- One button, പുറപ്പെട്ടു, then എത്തി. It is the same record as the Telegram button, so either place updates the other.
- The leave-by time uses the app's existing rules: the programme before it, the office's own km and time, tea break, map estimate. The prototype's figures are rough samples.
- For Delhi and other long trips, the same part shows flight or train, ticket and pickup from the existing trip records, and opens the trip page.
- Keep what the current app does and the prototype does not show: clash check, two programmes too close together, driver already busy, day confirmation, day sheet to print, delays passed on to later programmes. Put each where the calendar day or programme page needs it, quietly, and show the owner.

**Private time:** offer one more type, സ്വകാര്യം. It blocks the time and counts for clashes, but others see only "ഒഴിവില്ല". It never appears on the map, profile, reports or Telegram.

**Programme page** (pictures `cal-05`, `cal-06`): opened from any list or the calendar, full screen on the phone. The invitation comes first and large; a tap opens it full screen with zoom; several can be swiped. Then name, status, time, place with "വഴി കാണിക്കുക", contact with call and WhatsApp, description, travel, and the buttons to mark the status. Without an attachment the name comes first. Show PDF pages as pictures in the same place instead of a download.

## 12. Map

New section under കൂടുതൽ. Prototype: `app.html` → കൂടുതൽ → മാപ്പ്. Pictures: `app-06` to `app-08`. The drawn background is a stand-in with rough positions: use Google Maps in the real app, and keep the markers, filters, count badge and bottom card.

| Marker | Meaning |
|---|---|
| Green with a tick | Attended |
| Yellow | Upcoming programme |
| Blue | Fund work |

- Marking a programme as attended adds the green marker by itself. Only green is on at first; year, month and type can be filtered.
- A tap shows the name, date and invitation; for repeated visits, the count and list. Close markers join into a number.
- Cancelled and not-attended programmes never appear. "പട്ടിക" turns the map into the list of the same places with visits and works, including places never visited; a place without a position asks for a link there.
- Needs the Google **Maps JavaScript API** with a separate browser key limited to the site's address and a daily limit. Set the map region to `IN`. Do not use OpenStreetMap tiles, because of how they draw India's borders.
- Without a key, show the list and say in one line what is missing.

## 13. Google Maps links

Apply `maps-link-fix.patch` first and run its tests. It reads the exact pin, or the place's own Google id, instead of searching by name. If the place is not certain, say so and leave the field empty; never fill in another place of the same name. It was tested without real Google links, so test with links shared from the owner's phone before calling it finished.

## 14. Other pages

**ഇന്ന്** (`app-01`), in this order:

1. Now or next programme, tinted, with time left, when to leave, the driver, and the buttons വഴി കാണിക്കുക and വിളിക്കുക.
2. Today's programmes on the same timeline as the calendar day.
3. One line for tomorrow: how many, and when the first starts.
4. മറുപടി വേണ്ടത്: one programme that is over but not marked, with പങ്കെടുത്തു and പങ്കെടുത്തില്ല on the card; then one short row each for more of them, invitations to decide, a promise that is due, and a file that is not moving. Hide the whole part when nothing waits. Postponing is done on the programme page, because it needs a date.

**പരിപാടികൾ** (`app-03`, `app-04`): search by name, place or date; status filters that scroll sideways; cards grouped by date. Upcoming is chosen first, nearest day on top; the other filters show the latest day on top. Going back from a programme returns to the page it was opened from.

**പ്രൊഫൈൽ** (`app-09`, `app-10`): opened from the photo at the top left of ഇന്ന് and from the first row of കൂടുതൽ. In this order:

1. Photo with a camera button, name, post, constituency (state for a Rajya Sabha MP), term dates, time left. "തിരുത്തുക" opens the form of section 5; there is only one place where these are stored.
2. Tabs: കാലാവധി and the current financial year. They change everything below.
3. Programmes **attended only**: total, count by type, number of places with a link to the map. Upcoming, unmarked, postponed and cancelled ones never count.
4. Fund: balance, bar, വിനിയോഗിച്ചത്, ഇനി വേണ്ടത്, ആകെ, and works finished and in progress. Use the same functions as the fund page, so the two can never differ.
5. The latest 5 attended programmes with date, and "എല്ലാം", which opens the programme list with the attended filter.

- The photo goes through the existing upload code: checked by its bytes, re-encoded, location data removed, served only after sign-in.
- Counts include only programmes entered in the app. Do not guess earlier ones.
- Only the MP or MLA has this page. Staff keep their ordinary account page.

**കൂടുതൽ** (`app-05`): one simple list.

**ചെയ്യാനുള്ളവ** (`app-13`): open items by date, late ones marked, each showing the programme or work it came from. A tap on the circle finishes it.

**റിപ്പോർട്ട്** (`app-17`): one page as described in section 3.

The page for long trips (flight, train, tickets, pickup) and Settings → ആളുകളും വാഹനങ്ങളും have no prototype. Build them from the same parts: white page, quiet header, small tinted cards, one main action. Show both to the owner before going on.

Tablet and desktop: keep the app's side bar, limit the reading width, use the same parts. The phone comes first.

## 15. Design rules

- Take the colour variables from the `:root` blocks of `prototypes/app.html` and add them to the tokens in `globals.css`. Light and dark values are both there.
- White, charcoal and one red. Colour is only for status.
- Font: Anek Malayalam, already in the app. Body text 15 to 16 px, small text not below 13 px (12 px only for the bottom bar, map labels and counts, and the time in a chat bubble).
- Simple and small. Little information on each screen; details after a tap.
- Every new word goes into both dictionaries. Malayalam is the first language to check: long words must wrap, never be cut.

**Touch**

- Everything that can be tapped is at least 44 × 44 px, with space around it.
- Known small targets in the current app: the map link on the programme page, the place name in the day timeline, the map link and phone number in the venues list, the place name on ഇന്ന് (not a link at all), the "Today" link in the calendar.
- Forms: the keyboard must not hide the save button; use the right keyboard for numbers, phones and dates.
- Respect the phone's safe areas.

**Motion: five places only**

1. Page change: a short slide, bars stay still.
2. Tapped programme grows into its page.
3. Kerala / Delhi icon when the place changes: Parliament draws itself, the Kathakali eyes move once.
4. Map opens from the place name; green markers drop in.
5. The green tick draws itself when a programme is marked as attended.

Each under half a second, once. Nothing moves with "Reduce motion" on. Use React's `ViewTransition` and CSS. Do not add anime.js or another animation library.

Skill to add for this: Vercel's `react-view-transitions` from `vercel-labs/agent-skills`, commit `18e8440f8e9eebe072fe1617bf19af957e942a97`. Copy the files by hand; run no install command; do not auto-update. `DESIGN.md` wins over the skill. No other new skill is needed.

## 15a. Privacy

The app holds invitees' phone numbers and an elected member's whereabouts. India's data protection rules were notified in November 2025, and most duties begin in May 2027. This is not legal advice; the owner should have it checked.

- Collect only what a screen needs. A contact needs a name and a number, nothing more.
- Ask the MP or MLA, and whoever shares it, before using live location. Show when it is on and let them stop it with one tap.
- Delete raw location points after 7 days. Keep only "Kerala", "Delhi" or the state for each day.
- Delete contact numbers of finished programmes after a period set in settings; suggest 12 months. The name stays.
- One settings page for the Global Admin: who to contact about personal data, export or correct one person's data, and what to do after a leak.
- Phones and laptops get lost: a list of signed-in devices with "sign out", and two-step sign-in for the Global Admin.
- Never put a name, phone number or future place in a web address, a log or a push message shown on a locked phone.

## 16. Data

New tables, names to fit the current schema: member profile with term dates; fund; its limit by year and for the term; election period; link between programme and work; promise (extend the current task table); fund category with period; category amount by year; earlier spending; work; work stage; officer; work movement; added days; work document; alert recipient setting; open Telegram question; sent-alert record (unique key, so nothing is sent twice); place of the day (Kerala, Delhi or other).

- Every change writes `audit()` in the same transaction.
- UTC in the database, IST on the screen, through `src/lib/time.ts`.
- Every new action: `authorize`, Zod, then the rules. The usual rules in `AGENTS.md` for buttons, double presses and errors apply.

## 17. Order of work

Finish a phase, show it, wait for the owner's yes, then start the next.

| # | Phase | Finished when |
|---|---|---|
| 1 | Tag v1, new branch, separate database, maps patch | Old app still runs; patch tests pass |
| 2 | Tokens, shared parts (tinted card, timeline, sheet, tabs, filter chips), bottom bar | Parts match the prototypes in light and dark |
| 3 | Page list approved; one office role, Global Admin, MP / MLA settings with term | Two logins see the same; a normal login is refused the alert settings on the server |
| 4 | Finance removed | Not in any menu, page, route, report or export; tables untouched |
| 5 | Calendar, invitations, promises, travel and people, programme form, programme page, programme list, ഇന്ന് | Pictures match; invitation on top; postponing works; an answer on ഇന്ന് changes the calendar and list too |
| 6 | Funds, limits, election period, categories, earlier spending, works, profile page | All sums in 6.4 pass; the Meenara stadium example (₹1,00,000) shows the right balance |
| 7 | Stages, officers, movements | A file goes to the AE office and back, and the timeline shows it |
| 8 | Nine alerts, buttons, other time, recipients | Tested in a real Telegram test chat; a double press does nothing |
| 9 | Kerala / Delhi icon, calendar mark | Changes with the place; nothing of Delhi for an MLA |
| 10 | Works on the way | A real trip brought one message, not many |
| 11 | Map | Attended programmes appear by themselves |
| 12 | Motion, mobile audit, security review | See section 18; then five working days of trial in the office |

## 18. Checks before saying "done"

- `npm run typecheck`, `npm run lint`, `npm test`, and the end-to-end tests on the e2e database.
- **Mobile audit as a permanent test:** every page at 360, 390 and 412 px with real touch emulation. Fail on any tap target under 44 px, sideways scrolling, cut text or a covered button. Tap map, call, WhatsApp and attachment and check what opens.
- The existing full-page test only shrinks a desktop browser and does not measure touch. Do not rely on it.
- Pictures beside `screens/`, light and dark.
- The security review and attack tests that `AGENTS.md` asks for.
- Say plainly what was not tested. One Android phone and one iPhone must be tried by hand.

## 18a. Where the rules come from

- MPLADS Guidelines 2023: https://pbeso.punjab.gov.in/esostatic/Static/PDF/MPLADS/Guidelines/MPLADSGuidelines2023.pdf
- Lok Sabha replies on delays and the election code: https://eparlib.sansad.in/bitstream/123456789/2996263/1/AU4517_XZoTZM.pdf
- Kerala MLA funds: https://www.celsgd.kerala.gov.in/celsgd/gen/schemes_guidelines.php and https://finance.kerala.gov.in/lacadfOrdr.jsp
- Scheduling practice for elected offices: https://www.nga.org/wp-content/uploads/2018/10/Governors-Office-Onboarding-Guide-Scheduling.pdf
- Data protection rules: https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf

## 19. Questions for the customer

Work with the answer in brackets until the owner says otherwise. Do not stop for these.

- Do drivers and gunmen need a login? (No, Telegram only)
- One MP or MLA for each installation? (Yes)
- Who shares live location each day? (The person going along)
- An Assembly icon for an MLA in Thiruvananthapuram? (No, Kathakali only)
- Does an unused balance of each MLA fund move forward? (Ask; on for an MP's fund)
- Does the office want petitions and letters from the public in the app? (Not in this version)
- Real categories, amounts, stages, officers and current works? (Office enters them)

Ask before: deleting data, dropping tables, pushing, deploying, paid Google services, sending to real Telegram users.
