# Update 10: breaks and place now, works on the way, answers list, greetings (owner, 27 Dec 2026)

Final, after two rounds of logical check by two reviewers who questioned each other's points.

## Asked

1. The member's name never stands among the people going along. Said once on the person's page ("This is the member").
2. The sheet asks in this order: what for, where (a button with a soft moving ring), how long. A break has a kind: meal, tea, rest or something else (own words, in the app only). A break now shows on the dashboard,
   Today and the timeline, and the green mark stands still. Each length says when they would be there and how late.
3. "Be there at" only on programmes still ahead.
4. With the break an icon to send where they are now; everybody sees "about 12 km left". No Google cost.
5. The dashboard's last row: who is with the member now, opened with a tap.
6. **Only a person going along, the driver and the member may say a break now or send the place. The office only sees.**
7. Works on the way: between which two programmes, the free time, and add, other time, or not this one. The evening before at six.
8. "Needs an answer" holds only what needs one. A new flight time is "Good to know" with "Seen"; the web check-in is "Done".
9. A word after "left" and "arrived", early or late, to the member, the office leader, the people along and the driver.
10. One office leader, chosen by the Global Admin only. Called by name, never "sir".
11. Telegram messages laid out better: emojis and a line between the programmes.

## A. A break now, and the place

- `isWithThem` (`src/server/with-them.ts`) is the one rule, for the app and Telegram: on that trip as driver or along, the
  member's own login, or a person marked as the member. Checked again at the save, not only when the page is drawn.
  Planning a break ahead stays with the office.
- A second person is told that a break is on already. "We are moving again" keeps the minutes really taken.
  "Take back" takes only the last one.
- The place is sent once at the tap (or as live location in Telegram). Sealed; the history never says where. Not taken when the
  phone is unsure or the place is far off the way. Kept to the last 15 minutes. km left = the share of the known road, never Google.
- "Left" for the next programme ends "On now" of the one before. Worked out for the screen, never stored.

## B. Works on the way

- A flight or train of the day counts, whatever programme it hangs on: no time is offered across it.
- A stop is 30 minutes. Only works with time to stop are told: from the free time between two programmes, less the road, 15
  minutes to spare and a planned break.
- One message a day of travel: 18:00 the evening before; a day filled in later is told at 08:00 of the day.
  Under each work: from when until when, after and before which programme.
- "Add at 4:10 PM" is one tap; the free time is worked out again at the save. "Not this one" leaves it out for that day.
  The km limit stays in Settings, Alerts.

## C. The answers list

- An early "arrived?" is shown but not counted before its time. Information (`isInfo`) has its own part, "Good to know".
- "Seen" is for everybody: the notice stays open and is still sent on Telegram, it only leaves the list.
- A promise whose work is running is not on the list.

## D. A word after left and arrived (`src/lib/greeting.ts`, `src/server/greetings.ts`)

- Two minutes after the mark, so a mark taken back says nothing. From 5 minutes early or late. Never for a private programme.
- On time or early: thanks, to the member and the leader. Late: also to the people along and the driver.
- Late with time for the next: "no matter". Next one in danger: "leave at 6:10", or "a little quicker". The leader is asked to call
  sir or the people with them; the people along are asked to remind sir.
- One message, never two: with "running late" the greeting stands in that one. The switches of "running late" count.

## E. Office leader

`people.officeLeader`, at most one (partial unique index). Only the Global Admin ticks it, and replaces with "Yes, replace …".
Others see the mark only. Switched off or deleted: the mark ends.

## F. After the first tests (28 to 30 Dec 2026)

- A work beside the place where the day starts is not "on the way" when they go on by flight or train, or too far by road (owner, 28 Dec).
- While a private programme goes on, nobody's place is shown: until an hour after it is marked over or they left for the next one;
  unmarked, up to twelve hours from its start. "Send where we are" says "not shown just now" then, without a reason.
- "Install as an app" (owner, 30 Dec): icons in the manifest; one line on the first page and the sign-in page of a phone ("Later" is
  quiet for 14 days), always in Settings. Android asks its own question at the tap; an iPhone is shown the three steps.

## Database

`20270124090000_update10`: trips `breakNow`, `breakWords`, `hereSealed`, `hereAt`; people `isMember`; alerts `seenAt`.
`20270124100000_office_leader`: people `officeLeader`. Only new columns, safe to run twice.
