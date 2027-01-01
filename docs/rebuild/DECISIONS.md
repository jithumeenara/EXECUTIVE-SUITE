# Owner's decisions after the brief

These add to `REBUILD.md`. Where they differ, this file wins.

## Funds (24 Dec 2026, from the review of the fund plan)

1. **Money changes at "bill passed".** `committed(work)` uses the spent amount only once the work
   reaches the stage marked *bill passed / closed*. "Work finished" (the inauguration alert, alert 6)
   is the stage before it and does not change any sum.
2. **Starting stages: the nine of the plan**, in this order: ശുപാർശ നൽകി · ഭരണാനുമതി ലഭിച്ചു ·
   എസ്റ്റിമേറ്റ്, സാങ്കേതികാനുമതി · കൊട്ടേഷൻ അല്ലെങ്കിൽ ടെൻഡർ ക്ഷണിച്ചു · കൊട്ടേഷൻ സാങ്ഷനായി ·
   കരാർ ഒപ്പിട്ടു, പണി തുടങ്ങി · പണി നടക്കുന്നു (25%, 50%, 75%) · പണി പൂർത്തിയായി ·
   ബിൽ പാസായി, വർക്ക് അവസാനിപ്പിച്ചു. Stages stay custom, but five fixed marks must always be on
   some stage, because the rules count from them: recommendation (45 days), sanction (one year,
   three months), work started, work finished (alert 6), bill passed (sums).
3. **A year that went over its limit: both ways, a switch on each fund.** When it is on, the amount
   over the limit is taken from the next year's balance; when off, the next year starts from its own
   limit. It works together with the carry-forward switch. All carried figures are worked out
   again from the start every time (a work finished under budget in an old year changes later years).
4. **"Still to pay" for works of earlier years** is shown on the fund page: works sanctioned in an
   earlier financial year and not closed, sanctioned minus spent, in one line under the year figures.
   It is not part of this year's balance.

## Also from the review (no answer needed; follow the brief)

- The term limit worked out from yearly limits is the sum over every financial year the term
  touches (a term from June to May touches six years, not five).
- Election days are left out of the official time limits too (45 days, one year, three months),
  not only of the held-file days.
- The "this year" part of earlier spending stores its financial year.

## First setup (24 Dec 2026)

5. **A step-by-step first setup page.** On a new installation the office goes through it once, one
   step per screen, and can stop and come back: MP / MLA and term → funds and yearly amounts →
   categories → stages (the nine above, ready to change) → officers → works already running →
   money spent before the app. Every step can be skipped and finished later from Settings; the
   fund page says in one line what is still missing. Built with the funds (phase 6), the first step
   with the MP / MLA settings (phase 3).

## ഇന്ന് (24 Dec 2026)

6. **ഇന്ന് has two tabs**, because the page was bulky: **ഇന്നത്തെ പരിപാടികൾ** (now / next card,
   the day's timeline, one line for tomorrow) and **മറുപടി വേണ്ടത്** with a red count (programmes
   over and not marked with പങ്കെടുത്തു / പങ്കെടുത്തില്ല, invitations to decide, promises due, files
   not moving, and the notices that used to be the bell list). This replaces REBUILD.md section 14,
   point 4 on ഇന്ന്. With nothing waiting the second tab shows one quiet line and no count.
   On a wide screen the page is at most 600 px wide.

## Desktop, menu motion and profile (24 Dec 2026)

7. **The desktop view is made good on every page**; the phone view stays as it is. Wide screens get
   a proper side bar (the member's name and photo on top, the five places, the language switch at
   the foot), a wider work area, and two columns where a page has two parts (for example ഇന്ന്:
   the day on the left, മറുപടി വേണ്ടത് on the right). This replaces the 600 px limit of point 6
   for the desktop. Tablets keep one column.
8. **The bottom bar on the phone moves**: when another place is opened, a small marker slides
   under the new icon and the icon gives a short lift. Off with reduced motion.
9. **Every login sees the MP / MLA's profile** (not only the member): the photo large and centred,
   below it the name, designation, post and constituency, the term and years left, then the money
   spent and the rest of the details (REBUILD.md section 14, പ്രൊഫൈൽ, in a centred layout).
   Each person's own login settings stay under Settings.
10. **"Where now" on ഇന്ന് with motion** (owner, 24 Dec): the Kerala / Parliament / state / not-known
    icon sits at the top right of ഇന്ന് from now on (sample data until phase 9 brings the real place;
    then on every page after sign-in). The Kathakali face glances left and right now and then, the
    Parliament flag waves, a small green dot breathes while the place is known; the sheet draws the
    building in and the face glances once. All of it stops with reduced motion.

## How Telegram speaks (24 Dec 2026)

11. **Telegram asks like a friend** (owner): warm, natural, human words that build a relationship,
    never stiff office language. Applies to every alert, question, reminder and reply (phase 8),
    in both languages. Rules:
    - Call the person by name; one question per message; short lines.
    - The member (the main executive) is always addressed as **സാർ** / **Sir** (owner, 24 Dec), with
      respect, never by first name: "സാർ, ഇറങ്ങാറായോ?" / "Sir, ready to leave?". For a woman
      member the office chooses **മാഡം** / **Madam** in Settings → Member and term
      (`member.honorific`, "sir" or "madam", default "sir"). Everybody else (PA, people along,
      drivers) is called by name.
    - Say why it matters in a few words, then ask. Never blame or scold; never sound like a system.
    - The buttons answer in the same voice ("ഇറങ്ങി", "10 മിനിറ്റ് കൂടി"), and after an answer the
      bot thanks and says plainly what happens next.
    - Respectful always: the MP / MLA, the office and the drivers are all spoken to kindly.
    - Still no phone numbers, booking numbers or private notes, and never a guess shown as fact.
    Examples (words to be tuned with the owner; names are invented):
    - പുറപ്പെട്ടോ?: "അനിൽ, ഇറങ്ങാറായോ? 6 മണിക്ക് ശാസ്താംകോട്ടയിൽ എത്തണം. ഇപ്പോൾ ഇറങ്ങിയാൽ സമയത്ത്
      എത്താം." / "Anil, ready to leave? We are due in Sasthamcotta at 6. Leaving now gets us there
      on time."
    - Answer "10 minutes": "ശരി, കുഴപ്പമില്ല. 5:40-ന് ഒന്നുകൂടി ചോദിക്കാം." / "No problem. I will check
      again at 5:40."
    - Programme over?: "പരിപാടി കഴിഞ്ഞോ? കുറച്ചുകൂടി സമയം വേണമെങ്കിൽ പറഞ്ഞാൽ മതി." / "Is the
      programme over? If you need a little more time, just tell me."
    - File not moving: "മീനാറ സ്റ്റേഡിയത്തിന്റെ ഫയൽ 8 ദിവസമായി ഒരേ ഓഫീസിലാണ്. ഒന്ന് വിളിച്ച്
      അന്വേഷിക്കാമോ?" / "The Meenara stadium file has been with the same office for 8 days. Could
      you give them a call?"
    - മറ്റൊരു സമയം: "എത്ര സമയം കൂടി വേണം? ഒരു നമ്പർ അയച്ചാൽ മതി, ഉദാ: 20." / "How much more time?
      Just send a number, like 20."

12. **Never "MP" or "MLA" on a screen** (owner, 24 Dec): the app says **Member of Parliament** /
    **പാർലമെന്റ് അംഗം** (Lok Sabha and Rajya Sabha) or **Member of Legislative Assembly** /
    **നിയമസഭാ അംഗം**, after the post chosen in Settings → Member and term, and changes with it.
    Before a post is chosen it says only "Member" / "അംഗം". The post picker shows the full names
    (with Lok Sabha / Rajya Sabha). `houseOf(post)` in `src/lib/term.ts`; checked by
    `tests/unit/member-title.test.ts`. The codes MLA / LS / RS stay inside the data only.

13. **Programme page answers** (owner, 24 Dec):
    - **Private** stays as built: lists and the calendar say only "ഒഴിവില്ല" / "Not free"; the
      programme page shows everything to every office login.
    - **Delete** is wanted: a quiet red line "ഈ പ്രോഗ്രാം ഡിലീറ്റ് ചെയ്യുക" at the end of the page
      opens a sheet that asks once more. The programme, its letter and files go; its promises stay
      on To do; the audit line keeps what it was (`deleteProgramme`).
    - **A PDF letter** shows as a small first-page picture (thumbnail); a tap opens it full screen
      with every page, zoom and Download. Drawn in the browser by pdf.js (`src/components/pdf-view.tsx`);
      the file route still sends a PDF only as a download, never shown by the browser itself.
    - **Invitations are added by the office by hand** (Programmes → Invitations → +). The app does
      not read email or WhatsApp. A letter photo sent to the Telegram bot becoming an invitation
      is an idea for phase 8, if the owner wants it.

14. **Travel on the programme page** (owner said "start the travel part", 24 Dec; built as app-18 / app-19):
    - Under the place: "യാത്ര" with when to leave, km and time (the office's own figures win over
      the map estimate, which is road distance at 40 km/h), and from where (the programme before
      it, or the starting place typed for the first programme of a day). 15 minutes are kept free
      before every programme, as in the clash check, so the leave time can differ from the
      prototype by a few minutes.
    - One card "driver, vehicle / കൂടെ: …" with മാറ്റുക opens one sheet: driver, vehicle (its
      usual driver is offered), people going along, and folded "distance and time". ശരി saves.
    - One button പുറപ്പെട്ടു → എത്തി, from 12 hours before the start to 12 hours after the end;
      arrived counts from 2 minutes after leaving; the last mark can be taken back.
    - Said quietly under the travel: too little time after the programme before, cannot reach in
      time, may start late (delays passed on), the driver is on another trip then.
    - ഇന്ന്'s card shows when to leave (or when they left) and the driver.
    - People and vehicles: Settings → ആളുകളും വാഹനങ്ങളും; no login, switched off, never deleted.
    - Long trip (ദൂരയാത്ര, `/programmes/<id>/trip`, from "Flight, train and tickets" under the
      travel): flight, train, car or bus legs with times, the flight/train number, the PNR (kept
      locked, never on Telegram) and who picks the member up there (from the list, or a name and
      phone). The legs count in the clash check; a landing too close to the start is said in red.
    - Road km from Google (owner's yes, 24 Dec; billing on): Routes API, Compute Routes Essentials
      (driving, no traffic), asked once per pair of map points and kept in `road_routes` (180 days;
      no road or no answer: tried again after a day). A page reads only what is kept and asks
      after it has answered, so it never waits on Google. The office's own km/minutes win; without
      a key or with Google off the straight-line estimate stays. The key is typed in Settings →
      System (Global Admin), kept locked, never shown again; calls a day are capped (free amount).
    - Still to come: messages to the driver and people going along (phase 8). To ask the owner: the starting place of a day (the member's
      home?), a return trip with no programme after it, the tea break.
15. **Alerts** (phase 8, owner's yes 25 Dec; how the open points of brief section 7 were built):
    - The worker reads Telegram itself (long polling): there is no address on the internet that takes
      Telegram's messages. One bot can be read by one program only, so the old app and this one can
      never share a bot.
    - A login links its chat in Settings → ടെലിഗ്രാമും അലർട്ടും: password again, then a code that
      works once for 10 minutes. Somebody without a login (driver, gunman …) opens the bot and
      shares the phone number; it must be the number saved for exactly one switched-on person.
    - The link ends when the login is switched off, the password changes, the person's phone
      changes, or by /stop. Own quiet hours and phone alerts are on the same page.
    - Which login is "executive" or "PA" is chosen by the Global Admin on the login's page. It only
      decides alerts. One executive at most.
    - "3 more days" counts from today. "I will call" and "Let the PA see to it" are asked again
      after 3 days. "Still not moved" goes to the PA first, to the executive the next day.
    - What can wait joins one message at 08:00. More than three files at once become one list.
    - "Late" never changes the programme's official time. The others are told in a message of their own.
    - Quiet hours hold everything but "left yet?".
    - Phone alerts (web push) are a second way for: file not moving, last date near, left yet. They
      show no name, place or time.
    - Time limits (decision 45 days, completion 365 days, no payment: off, "left yet?" 15 minutes
      before) are changed by the Global Admin; for a member of the assembly the first two are off
      until a number is given.
    - On ഇന്ന് → മറുപടി വേണ്ടത് every office login may answer; the first answer counts.
    - "Work on the way" is in the list but not sent yet: phase 10.
16. **Lighter colour (owner, 25 Dec 2026: many tiles at once were too much, but the colours stay).** This
    wins over the pictures.
    - Programme rows (ഇന്ന്, calendar day, പരിപാടികൾ) and works have a very light form of their status
      colour with a thin edge. The one card for "now or next" keeps its full tint.
    - മറുപടി വേണ്ടത്: only "left yet?" is a full card. Everything else is a row with a small dot.
      "Attended?" is one list with അതെ (light green) / ഇല്ല (light red); five show, the rest open with
      one tap.
    - Edit is a pencil and remove is a bin, everywhere (`.icon-btn`); the words are the button's label.
      Large remove buttons in settings have the bin beside the words. Removing still asks first where
      it did before.
    - Lighter once more the same day: the tint tokens themselves (`--doneT` and the others in
      globals.css) are lighter than the prototype's.
    - പ്രൊഫൈൽ: a calm, slowly moving backwater picture stands behind the photo
      (`src/components/profile-cover.tsx`), still with reduced motion.
17. **Where now (phase 9, 25 Dec 2026).**
    - Sources until live location comes: what was attended or is on now, trips left and arrived, legs
      landed, a Delhi day marked by hand, and what somebody said with one tap. The latest wins; older
      than 24 hours, on the way to another state, or a place whose state is not known reads "not known
      now". Private programmes are never used, for the picture or for the Delhi mark.
    - The state comes from the map position (shapes kept in the app, no request to anybody), else from
      the words of the address or name, only when they are certain.
    - Every office login may correct it. The sheet shows up to three unfinished works within 15 km.
    - Delhi day in the calendar: by a programme's place, or by hand for up to 62 days at once.
    - A member of the assembly: Delhi reads "outside Kerala", is not offered, and the server refuses it.
18. **Works on the way (phase 10, 25 Dec 2026).**
    - One message at 08:00 on a day of travel (30 km or more, also counted from the last programme of
      the three days before): up to five works, nearest first, each with km, amount, stage, spent and
      who has the file; more than five: "and N more". Works or programmes added later that day send
      nothing new.
    - Straight lines between the places of the day; Google is never asked. On long legs it reads "about".
      A flight or train starts a new part: works under a flight do not count.
    - Distance: 50 km until the Global Admin changes it (1 to 300). Finished works only when switched on.
    - Private programmes are left out of the way, so a message never tells where they are.
    - Drivers and people who go along get it only when switched on, and only on a day they travel.
    - The day page (today and later) shows the works on the way, a planned programme's page the works
      near its place: three stand open, the rest with one tap.
    - Not built: a message at the moment the member comes near, which needs Telegram live location.
    - When a page fails, it says so in one line with "Try again"; the rest of the app stays.
19. **Map and places (phase 11, 25 Dec 2026).**
    - Google's script runs only inside a frame of its own (`/api/map-frame`) with its own policy; the
      app's pages keep theirs. It needs a second key, the map key: limited in Google Cloud to the
      site's address and to the Maps JavaScript API. The Global Admin saves it under System.
    - Free use only: at most 9,000 openings a month and 300 a day (Google's free amount is 10,000).
      Past that, without a key, switched off or when Google fails, the same places are in a list with
      one line that says why. Changing a filter opens no new map.
    - Attended and coming programmes only; private, cancelled and not attended ones are never there.
    - "Use where I am now" (owner, 25 Dec 2026): on the programme, work and place forms. One tap, one
      reading of the phone's position, written into the field as "name @ position"; nothing is sent
      or kept until the form is saved. A reading less exact than 200 m is refused.
    - A place known only from private programmes is never taken for another programme, and a name typed
      beside a position is kept (security review, 25 Dec 2026).
    - Accepted for now: the map frame has the app's own origin, so Google's script in it is trusted as
      Google's. A sandboxed frame sends no address, and the key limited to the site's address would
      then be refused. To be looked at again with the real key, or with a host name of its own.
20. **Link for the organiser (owner, 25 Dec 2026).**
    - Any office login makes a link that works once, for 15 or 20 minutes, 1 hour or 1 day, and sends
      it themselves (WhatsApp or copy). The app sends nothing. It can be ended before it is used.
    - The office chooses the kind of programme before it makes the link; the organiser only sees it
      (owner, 25 Dec 2026). The name and phone asked for are those of the contact person of the
      programme (coordinator), who need not be the one filling it in.
    - "Use where I am now" is a round light icon beside the place field, on every form.
    - The organiser needs no login: name, day, times, place (also "Use where I am now"), the contact
      person and their phone, what it is about. They see the member's name and nothing else of the office,
      not even whether the time is free.
    - What they send is an invitation to decide, never a programme on the calendar. Never private.
    - Only a hash of the link is kept. 30 tries a link. Switching a login off ends
      its links.
    - A place an organiser sent in is used for that invitation only, never for a later programme of the
      same name, until the office edits it on the map.
21. **Security page (phase 12, 25 Dec 2026).** Settings → Security: password, signed-in devices, two-step.
    - Everybody sees the devices signed in with their own login and can sign one or all others out.
    - Two-step sign-in is for the Global Admin, who turns it on (recommended, not forced): a code app,
      and ten spare codes shown once. A code is asked at every sign-in; there is no "trust this device".
    - Turning it off needs the password and a code. Lost phone and lost codes: `scripts/two-step-off.mjs`
      on the server.
    - 10 wrong codes lock the second step for 15 minutes. As the password was right, it is written in the
      history, shown on the Security page and sent to the person's own Telegram chat.
22. **Motion (phase 12, 25 Dec 2026).** The five places of REBUILD.md stand, each under half a second,
    nothing with "Reduce motion".
    - Page change and the programme growing from the tapped row are plain CSS on the content. The brief
      asked for React's `ViewTransition`; it held back updates of the page (the search in the map's list
      stopped answering, `phase11-map.spec.ts`), so it is not used. Do not bring it back without that test.
    - The tick draws only at the moment of marking, not when the page is opened later.
    - "പരിപാടി" is the one word for a programme on every screen (owner), also on the add, edit and delete buttons.
23. **Programme times (owner, 25 Dec 2026).** Two times are typed: the official start, and "Be there by"
    (എത്തേണ്ട സമയം), the time the organisers asked for. There is no end time any more.
    - "Be there by" may be empty (= at the start) and lies at most 6 hours before or after the start.
    - Leave-by, clash check, alerts and "where now" aim at the asked time; the usual buffer stays.
    - The app still needs to know when a programme is over ("attended?", the clash check): it counts one
      hour after the later of the two times, never past midnight. This is not shown as a time. An end typed
      earlier stays while the times of that programme are not changed.
    - The organiser's form asks for the same two times. This replaces "times" in point 20.
24. **What one amount of a fund is for (owner, 25 Dec 2026).** The office chooses for each fund: each year,
    every 2 years, every 3 years, or one amount for the whole term. Nothing is chosen beforehand and a fund
    cannot be saved without it. Funds made before this stay "each year".
    - Two and three years are counted from the first financial year of the term.
    - With one amount for the whole term the fund page has no "this year" part.
    - A category "for each year" follows the fund's period.
    - Changing the choice later puts the new amounts in place of the old ones; the history keeps the old.
25. **Two profiles (owner, 25 Dec 2026).** പ്രൊഫൈൽ has two tabs: the executive (`/profile`) and "My profile"
    (`/profile/me`) of the person signed in: own photo, name, user name, own Telegram and security. A photo
    is served only to the login it belongs to (`/api/my-photo` takes no id).
26. **Icons and air (owner, 25 Dec 2026).** Every option in every settings page starts with an icon on a light
    square, with space between the rows. The square's colour only groups a section, it says no status.
    ഇന്ന് has icons on its cards and on the day's line, with short, light motion. This widens "five places"
    in point 22: rows and icons may come in once (under half a second); with Reduce motion nothing moves.
27. **Call and WhatsApp (owner, 25 Dec 2026).** Call is a light green button with a phone; WhatsApp carries
    its own logo. One pair of components (`src/components/ui/contact.tsx`), nowhere else drawn by hand.
28. **Home, office and the stay for the night (owner, 25 Dec 2026).** Settings → Home and office holds both
    places and from which a day usually starts. A night can be somewhere else (a booked room, for up to
    30 nights at once), set on the programme or on the day.
    - A night belongs to the evening's date. The next day starts there.
    - The first trip of a day starts at the place written on that trip, else where the night was spent.
    - Without a position on the map no km is shown, and the page says so.
    - The history says that home, office or a stay changed, never the address. The home and the office are
      rows of their own that no programme shares; an old address that nothing uses is removed.
    - To work out the km, the position of the home goes to Google (Routes API, no name, no label), like
      that of any other starting place, and the km are kept.
    - Several nights at once ask before replacing another stay in between.
29. **Messages of the programme form (owner, 25 Dec 2026).** A clash and anything left empty come as a
    message over the page. OK closes it and goes to the first field marked; with a clash a second button
    adds it anyway. Everything left empty is named at once. The same on postponing and accepting.
30. **Attaching a file (owner, 25 Dec 2026).** One box that says what it is for, with a paper clip, a camera
    button on phones, and drop on a computer. The chosen file shows as a card with its picture, to change
    or take away before saving.
31. **The way to every programme (owner, 25 Dec 2026).** On ഇന്ന് and on the day, before each programme still to
    come: from where (home, office, the stay, or the programme before it), when to leave, and how far.
    A private programme gets no such line, and one after it does not say from where or how far.
32. **Long pages in parts (owner, 25 Dec 2026).** The programme page has tabs: Details, Travel, Promises.
    Details has one line for the travel that opens its tab. The title, the status and an invitation to
    decide stay above the tabs. A work has Stages, Details, Documents; Settings has Office, Funds, Mine
    (and Admin). `Panels` (`src/components/ui/panels.tsx`) is the pattern for other long pages.
33. **Second buttons are light blue (owner, 25 Dec 2026)**, in place of grey: `--btn` with `--btnI`. The one main
    button of a page stays red. Status colours and the green call button are not changed.
34. **Driver, vehicle and people for the whole day (owner, 25 Dec 2026).** What is chosen on a programme's
    travel goes on to the later programmes of that day, until the evening.
    - Changed half-way: from that programme on. Somebody who joins goes along from there; somebody taken off
      goes from there. Earlier programmes stay.
    - "Only for this programme" keeps the rest of the day as it was. A driver or vehicle chosen for one
      programme alone stays when an earlier one is changed.
    - A programme added later takes over from the one before it (else the one after it).
    - Never past the day, never on a trip that has left. Each trip keeps its own copy (`src/server/day-crew.ts`),
      and the history says which trip followed which.
35. **Where the day starts is asked (owner, 25 Dec 2026)** in the same sheet, on the day's first programme: last
    night's place (chosen beforehand), home, the office, or another place. It replaces the field under
    "Distance and time". Home and office are said by that word, never by the address.
36. **One list of people (owner, 25 Dec 2026).** There is no separate list of logins. One form: name, phone, and
    ticks that open their own fields: drives a vehicle; the executive's staff, with a designation; guest who
    stands in for somebody on leave, until a day; needs a login.
    - Nobody chooses "PA" or "driver" as a kind any more. Without the tick a person is the PA's staff. The kinds
      noted before (gunman, photographer) stay shown.
    - Every office login adds, changes, switches off and deletes people without a login. Giving a login, and
      the name, last day, switching off and deleting of somebody who has one, is the Global Admin's. A person and
      their login are switched off together.
    - A temporary login has a last day. After it the login opens nothing any more, at once, and the worker
      switches it off. The same for a guest with a last day.
37. **People and logins can be deleted (owner, 25 Dec 2026)**; this replaces "never deleted". Gone: the phone
    number, everything to sign in with, Telegram, phone alerts, own photo, the place on trips still to come. The row stays
    with the name only, for old trips and the history, and the name can be used again.
38. **Settings opens with its main menus only (owner, 25 Dec 2026)**: Member, Funds, People and vehicles, My
    login (and Global Admin only). Each opens its own menus (`/settings?tab=…`). This replaces the tabs of
    Settings in point 32.
39. **Photo of everybody, and the menu at the top right (owner, 25 Dec 2026).** A photo can be added with a
    person or later. Somebody with a login has the same photo there: one photo of each person, kept on the
    login when there is one. The office sees it in the people's list; without a login every office login
    changes it, with a login the Global Admin or they themself. At the far right of every page, beside the
    place picture, stands the photo (or the first letters) of who is signed in; a tap opens the executive's
    profile, one's own profile, and sign out.
40. **Settings has the theme and sign out on its first page (owner, 25 Dec 2026)**: system, light or dark, for
    that browser only.
41. **Nobody else learns that there is a Global Admin (owner, 25 Dec 2026).** For every other login: no word of it
    on a screen, in a message or in the words sent to the browser (`src/lib/client-words.ts`); what the Global
    Admin did reads "The office" (`src/server/hidden-admin.ts`); the login is in no list; its pages answer
    "not found". New pages that show who did something use `nameFor`.
42. **A promise says where it was made, is asked about before it is ticked, and "done" is told (owner, 25 Dec
    2026).** On To do each promise shows its programme and day; a tap opens that programme (a private one reads
    "Busy", as in every list). Ticking, and ticking back, asks in a popup first; only OK counts. When something
    is done, a tenth alert, `taskDone`, goes to Telegram at once: the executive and the PAs, changed by the
    Global Admin like the others. It says what, at which programme and who ticked it, never the name of a
    private programme, and for a private one only to people with a login. The reminder the evening before names
    the programme too.
43. **The week moves date by date (owner, 25 Dec 2026).** The dates of the week view scroll sideways and stop at
    any date: the first of the seven shown. A swipe over the list moves one day, the arrows a week.
44. **Nothing is taken away without being asked (owner, 25 Dec 2026).** Every delete, remove, end of a link and
    sign-out of another device asks in a popup or sheet first (`AskForm` in `src/components/form.tsx`, or the
    page's own sheet); the harmless button has the focus. New delete buttons use it. A to-do can be deleted.
45. **On a phone a finger moves between tabs (owner, 25 Dec 2026)** (`SwipeTabs` in the shell): the tabs of Today,
    Fund, Profile, a programme and a work, rows of filters, the menus of Settings (now in one row on each of
    them), the day and the month. Not from the edge of the screen, a field being written in, a row that scrolls itself, or while a
    popup is open.
46. **A work can be made from a promise (owner, 25 Dec 2026).** Add a work → "Take from To do" lists the promises not
    done yet and without a work; the chosen one gives the name and is linked (`todos.workId`). To do and the
    programme then show the work and the stage its file is at, and the work shows where it was promised. One
    promise has one work; when the work is taken off, the promise is free again. Finishing the work does not tick
    the promise: a person does.
47. **More than one home and more than one office (owner, 25 Dec 2026).** Settings → "Homes and offices" is a list:
    each has a place and, when there is more than one of its kind, a name of its own ("Delhi flat"). One is
    where a day usually starts. The night's stay and "Where does the day start?" offer each of them by name,
    never by the address (`member_bases`, `src/server/bases.ts`). This replaces the one home and one office of
    points 28 and 35. One that a coming night or trip uses is not taken off, nor the usual one until another is chosen for that; old days keep its name. At most
    12 altogether.
48. **Telegram says when it is connected (owner, 25 Dec 2026).** While the link is open the page asks every 3
    seconds and turns to "Connected" by itself, then offers the test message. An address another program left on
    the bot (as the old app did) keeps the messages away: the worker takes it off, with the waiting messages kept
    (`getUpdates` in `src/server/telegram/api.ts`). System has "Check the bot".
49. **Every change of a programme and of a work can be read (owner, 25 Dec 2026)** by every office login: a tap on
    the last-change line of a programme, or "All changes" under a work's details. In the reader's language, with
    old and new values (`src/lib/history-lines.ts`); ids are never shown, a phone number is only "changed", the
    Global Admin reads "The office". A new `action` or field gets its word in `itemHistory`.
50. **Personal data page (owner, 25 Dec 2026)**, Global Admin only (`/settings/privacy`, REBUILD 15a): after how
    many months the phone numbers of finished programmes go (contact and pickup; the names stay; nothing goes
    until months are chosen, and it asks first with the number of programmes), one person's data to look up,
    correct and download, who answers questions, and what to do after a leak. What was looked up is not logged.
51. **The nightly backup is shown on System (owner, 25 Dec 2026):** when, how big, red when it failed or is older
    than 26 hours. `deploy/backup.sh` writes the rows `backup` and `backup-failed` in `worker_heartbeats`.
52. **A programme's place has a name and, below it, a link (owner, 25 Dec 2026):** "Neendakara harbour", "just past
    the bridge", then a pasted Google Maps link or the phone's position. The link is kept as pasted (Google's own
    https hosts only, `places.link`) and a tap opens it; no "fetch" button. It is read for the position while
    the programme is saved; when it does not tell, the link is kept all the same. The organiser's form has both too.
53. **Times have AM and PM, in both languages (owner, 25 Dec 2026):** on every page, in messages and in reports
    ("6:05 PM", `clockWords`); this replaces "രാവിലെ / വൈകിട്ട്" beside a time. A time field (`TimeField`) opens
    hours, minutes and AM / PM with the time chosen before already marked; it can be typed too. "Be there by" has
    a "=" button: the same time as the official start, and it follows when the start is changed. Left empty it is
    the same as well.
54. **The types of a programme are the office's own list (owner, 25 Dec 2026):** Settings → "Types of programme",
    and "Add a type" right in the programme form. Added, renamed and taken off by every office login
    (`programme_kinds`, `src/server/kinds.ts`). One taken off is no longer offered; programmes that have it keep
    it, and the same name typed again brings it back. "Private" cannot be renamed or taken off: it hides the
    programme, and an organiser is never offered it. A name typed by the office is the same in both languages.
55. **Papers of a vehicle and a driver's licence (owner, 25 Dec 2026).** A vehicle's page lists insurance,
    pollution, fitness and tax, and others the office names itself (permit, RC book): until which day, and a photo
    or PDF (5 MB, opened by office logins only). A new vehicle goes straight on to that page. A renewed paper takes
    the place of the old one. Somebody who drives, a guest too, has a licence number (sealed, never in the history)
    and its last day; both go when they no longer drive or are deleted. Within 30 days of a last day, and when it
    is over, the list says so. Every office login. No message is sent about it yet (`src/server/vehicle-papers.ts`).
56. **A picture for every state (owner, 25 Dec 2026).** Each state and union territory has its own small drawing
    (`src/components/state-icon.tsx`; Kerala keeps the Kathakali face, a Parliament day the Parliament building). The
    picture at the top right and the one on each date of the calendar change by themselves with the schedule: places
    of programmes, where flights and trains arrive, a night's stay, "now in ..." said by the office, Parliament days
    (`dayStates`, `src/lib/day-states.ts`). A private programme gives no state away, and a member of the assembly
    never sees Delhi. The name is always said with the picture.
57. **The calendar shows the chosen date's schedule under the month (owner, 25 Dec 2026).** A tap on a date
    shows it at once, without a new page; the corner arrows open that date alone on the full screen, where a swipe
    goes to the next or the previous date. The add button takes the chosen date along (`MonthBoard`).
58. **Parliament days, and who works at which office (owner, 25 Dec 2026).** For a member of Parliament a session is
    added from the calendar, without Saturdays and Sundays unless wanted (the days marked "Delhi" before are these
    days now). The night before such a day is taken as spent at the home or office in Delhi unless another is chosen.
    Everybody under People may have an office from "Homes and offices", and each office one main contact
    (`people.baseId`, `mainContact`): shown with a call button on days in Delhi, whose staff also come first in the
    lists of drivers and people. An office taken off the list leaves its staff without one.
59. **The day's schedule on Telegram (owner, 25 Dec 2026).** Every morning at a set time (Settings → Alerts, 7:00 AM
    until changed) the whole day goes to the member and to the people ticked there, or to everybody. It says times,
    places and trips; it never says who goes along. A person without a login gets it only when ticked.
60. **"schedule" in the chat (owner, 25 Dec 2026).** The bot asks with buttons: today, this month or a date. For a date
    it shows how to write it (25/12/2026) and answers with that day. A login may ask for any day; a ticked person
    without a login only for today; nobody else gets an answer about the schedule.
61. **A work on the way can become a stop (owner, 25 Dec 2026).** When a work under way lies within the set km of the
    day's way, the question goes out on its own: "stop there?". On yes it offers the gaps between the programmes
    where the stop fits, or a time of one's own, and adds it as a programme after the usual clash check
    (`programmes.workId`, `src/server/visits.ts`). The same is offered on the day's page. Nothing is added by itself.
62. **The member's own login and the name of the post (owner, 25 Dec 2026).** Settings has a row for the member's
    login (Global Admin only). Profile, menus and lists say the post chosen in Settings in full ("Member of
    Parliament", "Member of Legislative Assembly"), never "Executive" (`src/lib/member-title.ts`).
63. **Uploaded files keep their own security header.** The general headers in `next.config.ts` win over those of a Route
    Handler, so the strict rule for files and photos stands there too.
64. **The dashboard (owner, 25 Dec 2026).** The home page has three tabs: Dashboard, Today and what waits for an answer.
    Each login chooses in Settings which one the app opens with (`user.homeView`; Dashboard unless Today is chosen);
    the first place of the bar is then called Home or Today. The dashboard: a greeting for the time of the day, a
    running clock (India's time), the next programme, the next seven days, the fund of the term (total, spent, left) and
    four counts of the term: programmes attended, promises to do, works under way, works completed. The sums are those of
    the fund page and the profile (`allFundsTotals`), never worked out twice. The bar rises in an arch over the open place.
65. **A red mark between two programmes that do not fit (owner, 25 Dec 2026).** Added or postponed in spite of the
    warning, they keep a small moving red "!" between them on Today, on the day and under the month. A tap says how late
    it may get and when to leave the first at the latest (`src/lib/day-clash.ts`). "Leave at" on the other lines stays
    as it was; the mark comes only where there is a real problem and goes by itself once the day fits.
66. **The sign-in screen (owner, 25 Dec 2026).** A soft moving sky with two journeys, drawn by the page itself: no
    picture and no script to wait for (`src/app/login/`). The password can be looked at.
67. **"Arrived?" and "Left from there?" (owner, 26 Dec 2026).** At the time to be there the app and Telegram ask
    "arrived?"; on time, now, a time of one's own, or so many minutes more (5, 10 or any number), after which it is asked
    again. At the end of a programme they ask whether they left; "so much longer" moves only the assumed end, never the
    official time. Arriving early can be marked, also without "left". The first answer counts. No question about the end
    when "left yet?" for the next programme says the same (`src/lib/alert-due.ts`, `src/server/alert-moves.ts`).
68. **On time or not (owner, 26 Dec 2026).** A report and a line on the dashboard: at how many places on time, at how
    many late, how many nobody marked. Up to 5 minutes after the time to be there is on time (`src/lib/on-time.ts`).
    Private programmes are never counted.
69. **Papers and licences (owner, 26 Dec 2026).** A reminder 30 and 7 days before a vehicle's paper or a driving
    licence ends, once each, to the office and only the driver concerned. In the app only in the last week.
70. **Parliament and other states follow the schedule (owner, 26 Dec 2026).** Parliament is a type of programme; a whole
    session is added at once, one programme for each day, its place by itself. The picture follows the schedule: saying
    "Delhi", "Parliament" or another state that today's schedule does not have opens a message and marks nothing.
    Replaces the days marked by hand (57); old marks count until taken away. Never offered for a member of the assembly.
71. **Several officers for a stage (owner, 26 Dec 2026).** Each stage and each move of a file takes one or more officers
    from the list; a new one (name, designation, phone) can be added right there. Phones are sealed.
72. **The member's login has one profile (owner, 26 Dec 2026).** It shows the member's photo by itself and has no
    "My profile"; a photo changed there is the member's. Other logins keep both.
73. **Why the map does not load is said on the page (owner, 26 Dec 2026).** Google's own reason (address not allowed,
    service not enabled, billing, wrong key) stands above the list, in plain words (`src/lib/map-problem.ts`).
74. **A promise ends in one of three ways (owner, 26 Dec 2026).** It is not ticked. "Make it a work" links a work, whose
    stage then shows on the promise; when that work is finished the promise is kept by itself, and it opens again when the
    file moves back or the work is removed. "Cannot be done" needs a reason. "Done without a work" needs a line on what
    was done. Only something on To do without a programme keeps its tick (`src/server/promises.ts`). Replaces the last
    sentence of 46.
75. **Sittings of the member's house (owner, 26 Dec 2026).** One picture on the page that adds a programme (and on the
    calendar's day): Parliament for a Member of Parliament, the assembly for a Member of Legislative Assembly, never the
    other one. Days, start and end are given; one programme is made for each day, with its place by itself, and the
    calendar shows the house on that day. Sittings are the only programmes with a typed end, so a programme inside one is
    a clash that is told. They are no longer a type in the list of types. Extends 70.
76. **Messages off during a sitting (owner, 26 Dec 2026).** Chosen with the sitting, on from the start. Everything that
    goes to the member's own login (Telegram, phone alerts) waits until the sitting is over or "left" is said; the
    office's own messages are not held (`memberInSitting`, `src/server/parliament.ts`).
77. **How far the day has come (owner, 26 Dec 2026).** On today's line the way behind is green with a light running along
    it, and a mark with two rings stands at the programme on now or on the way between two. By the clock; "arrived" and
    "left" count first (`src/lib/day-progress.ts`). With reduced motion it stands still.
78. **"Left" or "Arrived" tapped late (owner, 26 Dec 2026).** More than 5 minutes after the time it is asked when it was:
    on time (that time), now, or another time; nothing is saved before one is chosen. The same in the app and in
    Telegram. For leaving the time is "leave at"; where the travel time is not known the time to be there counts and "on
    time" is not offered (`lateMark`, `src/lib/trip-rules.ts`). In time it stays one tap.
79. **Each day of a session may have its own hours (owner, 26 Dec 2026).** The usual start and end count for every day;
    a day that differs is tapped in the same sheet and gets its own (`src/lib/sitting-days.ts`). Extends 75.
80. **The programme's page reminds (owner, 26 Dec 2026).** When the time to leave (or to be there) is over by more than
    5 minutes and nobody marked it, a moving bell beside the status opens the question of 78. Marked, or still in time:
    nothing is shown.
81. **Calling who has the file (owner, 26 Dec 2026).** Each stage has its number of days (Settings) after which the
    alert comes; in the app that alert has a call button for every officer of the stage with a phone. Phones never go to
    Telegram.
82. **Running late (owner, 26 Dec 2026).** From the time somebody marks ("left", "arrived", "left from there") the app
    works out when the next programmes are reached. More than 5 minutes late: said on today's schedule and on the
    programme's page, and one message for each mark (alert "The day is running late", not held by quiet hours). Never
    from the clock alone, never where the travel time is not known, and no official time moves (`src/lib/delay.ts`).
83. **A time that looks wrong (owner, 26 Dec 2026).** A way marked as done in less than half of the time it takes (20
    minutes or more, without a flight or train) is asked about: correct the times, or say why it is right. The reason
    is kept for those two times only and stands in the history. Nothing is changed by itself (`src/lib/day-note.ts`).
84. **Pictures, not text (owner, 26 Dec 2026).** Late, a time that looks wrong and "not marked yet" are small moving
    pictures beside the programme; the words come only in the popup of a tap (`src/components/ui/day-mark.tsx`).
85. **On now has its own word and colour (owner, 26 Dec 2026).** Upcoming is yellow, on now is blue, attended is green,
    over but not marked is orange. On now: from the time to be there (or "arrived") until its assumed end or "left from
    there", the same times as the moving mark of 77, whose ring is blue at a programme (`shownStatus`).
86. **Arrived answers "attended?" (owner, 26 Dec 2026).** "Left from there", or "arrived" once the programme is over,
    marks it attended by itself (in the history as the app). Only a programme with neither mark is asked about. What a
    person has said is never changed; a mark taken back takes this back too (`attendIn` in `src/server/trip-marks.ts`).
87. **Keys and the bot as rows (owner, 26 Dec 2026).** On the System page a missing key or bot is "+ Add"; one that is
    there has a tick and is tapped to change it. A saved key is never shown again. "Verify Google keys" asks Google
    once for each use and shows a tick or the reason in a popup; it counts in the free daily amount.
88. **A flight or train of its own (owner, 26 Dec 2026; update 7).** It has its own page with the ticket (number, photo or
    PDF, for logins only; the file goes 30 days after), new time, got on, landed, called off. It stands on its own date
    in the day, and nights follow it. Postponing or deleting a programme does not take the ticket with it; those of a
    private programme go with that. Extends 26.
89. **Vehicle there (owner, 26 Dec 2026).** Every arrival by train or flight has one part for the car at the other end:
    who arranges it, its driver, vehicle and where it waits. The constituency car never goes ahead by road; the day's
    driver and car end at the station.
90. **One person in charge of each home or office (owner, 26 Dec 2026).** Chosen on either page; one person may have
    several. They get only that place's messages, the PA gets all. Nobody chosen: the PAs.
91. **Links without a login (owner, 26 Dec 2026).** One to fill in the driver there (works once; counts when the office
    says yes), one for that driver (arrival, place, whom to call; the number on the day, or from 12 hours before; over 12 hours after). Sent
    by the office on WhatsApp. Changing the driver, who arranges it or the place ends the old link.
92. **Asked again (owner, 26 Dec 2026).** "Left yet?", "arrived?", "over?", "landed?" without an answer come again to
    those on the trip after 15 and 30 minutes, then the PAs are told, whatever the switches say. Settings: twice, once,
    not at all. The member is never asked twice. The older message leaves the chat (`src/lib/ask-again.ts`).
93. **Live location (owner, 26 Dec 2026).** Shared by the person going along or the driver with Telegram's own button;
    they switch it on and off. Only on a day they travel, only the last place, sealed, for logins only; gone when they
    stop or the journey is over, also past midnight (owner, 27 Dec 2026): at most three hours after the last programme. The history says on and off, never where (`src/server/live-places.ts`).
94. **Clearing the Telegram chat (owner, 26 Dec 2026).** For each person: never (as it starts), after 1 day, 3 or 5
    programmes. Only what is answered or over; 48 hours are Telegram's limit, so 46 at the latest. The app keeps its own.
95. **Numbers in sentences.** A phone number somebody types into a title, reason or note is masked in the history and in
    Telegram (`src/lib/mask-phones.ts`); the page itself shows what was typed.
96. **A mark is taken away only after asking (owner's report, 26 Dec 2026).** A pressed "Attended" or "Not attended" tapped
    again asks in a popup first. What a person took away the app does not put back by itself; it asks again, until "arrived"
    or "left from there" is marked anew: that answers it. The question row names the time.
97. **The time section after arriving (owner, 26 Dec 2026).** Once "arrived" is marked: was to be there by, arrived, and
    after leaving, left from there. The times are the marked ones (put right on Travel). "Be there at" is only for before.
98. **Greeting and nights (owner's report, 26 Dec 2026; update 8).** Messages greet by the time of day; "good morning" only
    in the morning. What is counted in days (a file waiting, papers) waits for 8 in the morning and is not sent from 20:00
    on, unless it is about today or tomorrow or would be too late (`waitsForMorning`, `src/lib/alert-due.ts`).
99. **"40 minutes are enough" (owner, 26 Dec 2026).** One hour stays what is counted and the form asks for no length.
    Where the next one cannot be reached, the red "!" and the message on saving turn it round: leave at 10:40, that is so
    many minutes there. Yes keeps it as the end the office said (`programmes.endSaid`), told apart from a counted one,
    and it can be taken back on the day. Not asked for less than 10 minutes, a sitting, a private one, or a time that is over.
100. **The time check (owner, 26 Dec 2026).** They come from the programme before that ends last. The first of a day is
    checked against the last one before it, on whatever day; a "leave at" on another day says its date. 15 hours or more by
    road is "too far by car": no "leave at", the ticket is offered, a flight or train answers it, and no works on the way.
    "Left from there" is the end. Typed km and minutes count only for the road they were typed for (`trips.ownRoad`).
101. **A whole session changed at once (owner, 26 Dec 2026).** From a sitting's page, the day or the month: first and last
    day, usual hours, a day's own hours, days without a sitting. A day that has begun stays as it is. A day left out is
    called off, not deleted, and comes back when ticked again. A day with a ticket, or a clash, is told before anything is
    saved; if somebody changed a day meanwhile, nothing is (`src/lib/session-edit.ts`, `src/server/sessions.ts`).
102. **After the deep review of updates 5 to 8 (27 Dec 2026).** "10 minutes more" on "left yet?" makes only the programme
    they are still at longer (going on, or over for less than 30 minutes; `stillAt`), also past
    midnight, there by an hour at most for one answer. Such a one belongs to the evening, never to the next day's way. "Left from there"
    counts as leaving for a flight or train back only when it was about time to (`leftForStation`). A ticket that was just
    changed makes no new message for 5 minutes, but keeps those that wait. An end somebody said is not made longer by coming
    late (`endKnown`). One mark, one "running late" (`lateMarks`), also over midnight, by the road from the one just before. A flight or train since the day before
    answers "too far by car" for the first programme, whatever it hangs on. "So many minutes are enough" can be taken back
    on the programme's own page. Moved to another day, "left" and "arrived" go (kept in the history). No red "!" for one
    they are at already.
103. **"Left" on the day's line (27 Dec 2026).** Once "left" is marked, in the app or on Telegram, the row of the way says
    "left at" in place of "leave at" (and "arrived at" once they are there), on Today and on the day's page. The green mark
    then goes from that row to the programme, also from home to the first one, by the time the road takes. It is an
    estimate, not a live place: it stops just before the programme until "arrived" is marked or the programme's time comes
    (`progressAt`, `src/lib/day-progress.ts`). Not for a private programme, nor with a ticket, whose own row says it.
104. **"Left from there" is leaving for the next one (27 Dec 2026).** Given on a programme, in the app or on Telegram, it also
    marks "left" for the programme they go on to that day (the first one not over by then; none when they go back to a sitting that still goes on), unless it is more than 60 minutes before the time to leave (then they
    go home or to the office first, and the line only says when they left from there), the two are at one place, or the way
    is too far by car. Nobody is then asked "ready to leave?". Corrected or taken back, the mark goes along; a "left"
    given for the next one itself is never changed (`leftForNext`, `src/server/trip-marks.ts`).
105. **The usual car is there by itself (owner, 27 Dec 2026; UPDATE9, A).** One vehicle is "the usual car" (Settings, the
    vehicle's page; the only one in use counts without the tick). It and its driver are on every way that is still ahead;
    the people going along never are by themselves. Two small icons beside "the day starts from" change it for the day,
    or until a date for the car; the same two on every programme, "from here on" or "only here". Another car in words and
    "no car from us" are choices too. The choice is kept, the car is worked out from it again after every change
    (`car_choices`, `src/lib/day-cars.ts`, `settleCars`). What has begun keeps its car. The day's line says
    "from here: …" only where the driver or car is another one.
106. **The car there (owner, 27 Dec 2026).** After any flight or train, also inside Kerala, the car arranged with the ticket
    is in the plan until the way back; "only to the place" ends it at the first programme. The usual driver takes them to
    the station and fetches them on the way home, so a way home asks for no car. While no home is marked as the usual
    start, the first home or office on the map counts as home; with none on the map, "away" ends with the day they arrive.
    A flight home with no programme after it is seen on the ticket only; no driver is told by the app.
107. **Breaks (owner, 27 Dec 2026; UPDATE9, B).** A small cup on the way: meal, tea or rest, 15 to 60 minutes or another
    number, a place if wanted. A planned one only makes the time to leave earlier and says how many minutes are missing;
    it never makes a clash or anybody late. One really taken, said with the same cup after "left" or on Telegram
    ("Break" under "left", then the minutes), moves "arrived?" and counts for "running late". "Take back" takes only
    the last one; those taken before it stay counted. Less than 30 free minutes between 12:30 and 2:30 is one quiet line on the day's page.
108. **Who may say a break now and send the place (owner, 27 Dec 2026; UPDATE10, A).** The driver and the people going along on
    that trip, and the member. No office login, whatever its role; everybody sees it. Planning a break ahead stays with the office.
109. **The place at a tap.** Sent once with the break, or as live location in Telegram. Sealed, never in the history, at most
    15 minutes old. "About 12 km left" is worked out from the known road, never by Google. It never marks "arrived" by itself.
    From two hours before a private programme (or when they leave for it) until an hour after it nobody's place is shown.
110. **Works on the way (UPDATE10, B).** Only where 30 minutes fit between two programmes; told at six the evening before
    (this replaces eight in the morning, which stays for a day filled in later). Added with one tap or left out for that day.
111. **The answers list (UPDATE10, C).** Only what needs an answer is counted. A new time is "Good to know" with "Seen"; the
    web check-in is answered with "Done"; an early "arrived?" is not counted before its time.
112. **The member never goes along with themself.** The person marked as the member, or with the member's exact name, is not offered.
113. **A word after left and arrived (UPDATE10, D).** From 5 minutes early or late, two minutes after the mark, never for a
    private programme, never twice for one mark. The member is "sir" or "madam"; the office leader is called by name.
114. **One office leader (UPDATE10, E).** Chosen and replaced only by the Global Admin; others see the mark without being told who
    may change it. The choice of who is in charge of a home or office is unchanged.
115. **Telegram layout.** Emojis at the start of lines, bold title, a dashed line between programmes. Still no phone numbers,
    ticket numbers or notes.
116. **Adding a person asks each thing once (owner, 30 Dec 2026; UPDATE11, A).** One office, with "in charge here" beside it;
    one last day for the person and their login; designation for everybody. A driver's new login starts with no office
    alerts (the messages of their own trips come all the same). The member is not asked about here.
117. **Who may add (owner, 30 Dec 2026; UPDATE11, B).** The Global Admin ticks on each login whether it may add people and
    whether it may add logins. Office logins there were before go on adding people; a new one may do neither until ticked,
    and nobody hands the right on. Passwords, switching off and deleting of logins stay with the Global Admin.
    Who is in charge of a home or office is the Global Admin's choice too (this changes the last sentence of 114).
118. **"Add Executive" (owner, 30 Dec 2026; UPDATE11, C).** In Settings, where the member is added and looked after, the
    word is Executive (this changes 62 there; Profile, menus and messages keep the post). Their photo and login are on that
    page; the login has the member's name, and a new name goes along to it and to the row in the people's list that is marked as theirs, never to somebody who only has the
    same name (that one goes along when the Global Admin changes it). Only the Global Admin marks a row as the Executive.
    Sir or madam is chosen, never assumed.
119. **Arrived shows as attended (owner, 30 Dec 2026).** While they are there the button "Attended" is already on; it is
    stored when it is over, or at once when somebody taps it.
120. **The calendar (owner, 30 Dec 2026).** The month is a card with the days of the week on a colour, Sunday in red; the
    words under it are short and stand on one line.
121. **MP or MLA everywhere (owner, 30 Dec 2026; UPDATE12).** Once the member is added, every page shows MP or MLA where the
    word Executive stood, in Settings too (this changes 118 and, for the words only, 12). Before that it is Executive.
122. **The first sign-in and the mail ID (owner, 30 Dec 2026).** A login made by somebody else is asked at its first sign-in to
    change the password, then to turn on two-step sign-in; both may wait, and the dashboard keeps saying what is missing.
    The user name of a new login is a mail ID; old names go on working. Phone numbers and mail IDs are checked while typed
    and again on the server. The given password typed again is not a new one.
123. **Devices (owner, 30 Dec 2026).** Right after signing in a popup says on how many other devices the login is open, with
    "Sign out" for each and for all. The Global Admin sees and ends the devices of every login; nobody else sees that.
124. **The member's login by somebody else (owner, 30 Dec 2026).** The Global Admin ticks who may add it. Only while there is
    none, only adding; the server refuses a second one, and a row that merely has the same name is never joined to it.
    Whoever is not the Global Admin is never told that a mail ID is taken, only that it cannot be used.
125. **Vehicles (owner, 30 Dec 2026).** A vehicle belongs to one or more offices (the only office counts by itself) and has a
    photo. The link for a car at the station takes a photo too: pictures only, written anew, one at a time, gone with a
    "no" and 30 days after the journey.
126. **A link from "Add programme" (owner, 30 Dec 2026).** An icon at the top opens the organiser link in a popup; what was
    typed stays.
127. **Private programmes (owner, 30 Dec 2026; UPDATE13).** Everybody else sees "Private programme" and the time, nothing
    more, and cannot open it: pages, search, history, alerts, Telegram, day sheet, files, tickets, reports and the
    personal-data search alike. The MP or MLA always sees it whole and chooses who else does; while they have no login,
    whoever sees it chooses. Whoever makes a programme private sees it until taken off. A driver who was not chosen is told
    the time only, and the page says so. This is the exception to "every login sees everything".
128. **A private night (owner, 30 Dec 2026).** No place, home, office or note is asked for or kept, and a place typed for that
    night before is deleted when nothing else uses it. The next day says that its start is not known and shows no way from
    there.
129. **Deleting funds, officers and places (owner, 30 Dec 2026).** Never used: gone. Used: off every list for good, the old
    record keeps the name. A used fund's money no longer counts on the fund page, the dashboard and the profile, and the
    question says so; its name can be used again. An officer's phone number is deleted with them. A place taken off the
    map stays with its programmes; typed again, it is a new place. Every office login may, as for adding.
130. **A new stage from a work's page (owner, 30 Dec 2026).** Name, where it goes among the stages still to come, the days
    before the alert, and whether it is for this work only or for all. For all works it also goes into the categories'
    own lists. It carries no mark; marks are given in Settings.
131. **What must not give a private programme away (security review, 30 Dec 2026).** After a private programme no time to
    leave, no lateness and no arrival time is said, only that the time is little (the office's own typed figures may
    stand). A clash with one says that there is too little time, without figures. Its driver's page and "also driving
    then" leave it out for whoever does not see it. A private programme never takes over the place of one its maker does
    not see. Only whoever chooses who sees it may make it open to everybody. No "running late" message is sent for a
    private one, nor carried on through it. "Left yet?" still comes in good time; that its hour hints at the road is
    accepted, for asked later it would be of no use.
132. **Deleting a stage that was used (owner, 30 Dec 2026).** As for officers: off every list for good, the old file moves
    keep the name, and the name can be used again. One that carries one of the five marks stays, because the sums and
    alerts count from it; its name can be changed. Every delete at the end of a page is a light red button, not a line
    of text.
133. **What the mascot goes by (owner, 30 Dec 2026).** Only what is marked and planned and what this login sees on the page
    anyway. In the air, on the train or there is said only when marked, never by the clock. A private programme somebody
    may not see gets the plain office picture, with no name, time or place.
134. **No jokes at a death.** A title with a word of death, funeral or condolence (both languages) gets the quiet picture:
    a flower, no shouting, no hurry, nothing to tap. The list of words is in `src/lib/mascot.ts`.
135. **Its voice is off until somebody turns it on**, on that device only, and only where the device has a voice for the
    language. By itself it then speaks in the office, on the road and in a break; never in a meeting, in the House or at
    a visit, unless it is tapped.
136. **It rests when nobody looks** (another tab, scrolled away, "Reduce motion") and is loaded after the page, so that the
    dashboard does not open slower.
137. **How the member is called (owner, 30 Dec 2026).** Sir, Madam, or the office's own word ("സഖാവ്" / "Comrade"), typed in
    the form of the member, one for each language. It stands in the messages and in what the mascot says. Kept as one
    value in `member.honorific`; letters only, 30 at most; the Malayalam endings are made in `src/lib/honorific.ts`.
138. **The mascot knows who reads it (owner, 30 Dec 2026).** The member is spoken to. Everybody else hears about "Manoj Sir"
    and what is theirs to do: who drives this trip, who goes along, who fetches them at the other end, who works in the town
    they go to (or near Parliament while it sits), the office leader, a driver who does not drive it, the rest. Whoever
    drives is never hurried, gets no jokes and is told to look at the road. What somebody has to do with a private
    programme they may not see is never worked out.
139. **The flight or train it speaks of** is the one they are on; then one that should have left, the next one, and last one
    that should be over. Its places come from that ticket alone.
140. **Free time (owner, 30 Dec 2026).** With no programme, after the last one, and when more than two hours are left: a
    greeting for the hour, a word about the meal, rest, and one joke, another one each hour. Not on a day with a funeral.
    Without the mascot the dashboard stays exactly as it was in update 13.
141. **The voice of the mascot (owner, 31 Dec 2026: "All implement using option A").** One man's voice for both languages,
    made beforehand with the free model Svara-TTS (Apache 2.0) on our own computer and kept in `public/voice`. No Google,
    no Sarvam, no voice of the phone, and no word is sent anywhere. It is off until somebody switches it on, on each device.
142. **Names, titles, places and times are said too (owner, 31 Dec 2026).** They are not known beforehand and the server is too
    small for the voice model. The app writes the line down, a computer of the office makes it with the same voice and
    sends it back (`voice-maker/`), about a minute later; the lines of today and tomorrow are asked for by themselves.
    Until then, or with the computer off, the voice says the same line without them ("The time to leave for the next
    programme is written here"). A speech reader checks each one; one it does not understand is left out. How late they
    are and how far it is changes each minute and is only written. Nothing of a private programme or a funeral is ever
    written down for the voice. The Global Admin makes the computer's key under System; only its SHA-256 is kept.
143. **When it speaks.** Each line once, then only written; a tap is always answered aloud. Never while they are at a
    programme, never to the driver on the road, never on a quiet day, nothing of a private programme: as before.
144. **It moves with a skeleton (owner, 31 Dec 2026).** Shoulder, elbow, wrist, hip and knee follow each other, and the
    gesture, the face and the voice go with the feeling of the line: wave, tell, ask, think, laugh, eat, rest, sad.
145. **Off for everybody at first (owner, 31 Dec 2026).** Only the logins the Global Admin ticks have the mascot, its voice and
    its options under Settings; every other login sees nothing of it. This replaces "both start on" of update 14: with this
    update it goes from every login once, and the Global Admin ticks who shall have it.
146. **What matters first, then silence (owner, 1 Jan 2027).** It says the lines that matter one by one, the next programme and
    when to leave before all else, with 15, 30 and 45 seconds of silence after them; the bubble goes meanwhile. Jokes, meals and
    rest come one at a time and only when the page was looked at for three minutes without a break; after all was said, every
    five minutes. Nothing is said or moves while the screen is off; back after ten minutes, it asks the
    server how things stand and only then says what matters once more; nothing old is said, neither written nor aloud.
    Something new is said at once. Late: its three lines again every 45 seconds. This replaces "the next line follows" of 143.
147. **It lives while it is silent (owner, 1 Jan 2027).** In the office it stands about, walks to the window and back, sits down
    and stretches, in no fixed order; it does not wave all the time. It walks back before it speaks. On a day of mourning it only stands.
148. **Its voice is chosen in Settings (owner, 1 Jan 2027).** Under "Chemban on the dashboard": sound or no sound, for this phone or
    computer only, and off until chosen. No loudspeaker button stands on the picture any more. Switched on, it says a word at once.
149. **In an emergency it comes on any page (owner, 1 Jan 2027).** Three things and no other: 5 minutes past the time to leave and not
    marked as left; 10 minutes or more late on the road; 5 minutes past the time to leave for a flight or train. A small card at the top,
    with Open and Close, gone by itself after half a minute; once for each matter on a device, and once more when it is half an hour. Only for logins
    that have and show the mascot, never to whoever is driving, never on the dashboard (it stands there already), never
    about a private programme the login may not see. Quiet and without sound before a funeral, and no sound during a programme.
    The app asks `/api/mascot` once a minute while it is looked at. Rules: `src/lib/mascot-urgent.ts`.
150. **Home is one tap away (owner, 1 Jan 2027).** The bottom bar stands on the inner pages of the phone too. This replaces "no bottom bar" of
    REBUILD.md 3 for the day, the programme, the trip, the ticket and the work. Forms and the letter stay without it (`noBar`), so that
    a tap by mistake does not lose what was typed.
151. **The arrow really goes back.** When the page it names was open before, it goes back to that one; else it takes this page's place. The
    phone's own back button then does not walk through the same pages again and again.
