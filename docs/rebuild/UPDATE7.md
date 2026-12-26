# Update 7: what the owner asked for (26 Dec 2026)

Not built yet. Starts after update 6 is live. The owner approved the plan with "Vehicle there" on 26 Dec 2026. "Exists" = in the app already, only to be connected.

## Said yes to

1. **Live location** of the person going along, from Telegram's own location sharing. They switch it on and off
   themselves. Seen in the app by the office only, never kept after the day.
2. **"Who is along today"** on Today: people, driver, vehicle, one line.

## Asked for in the same message

3. **The person going along marks most things** ("left", "arrived", "over"), so the questions matter most to them.
   A question nobody answered is asked again, once or twice, and then the PA is told.
4. **Clearing the Telegram chat**, chosen for each person on their own page: after 1 day, after 3 programmes, after 5
   programmes, or never. Only messages that are answered or over. Telegram lets a bot delete a message for 48 hours only,
   so a message is taken away before that at the latest. The record in the app stays.
5. **Parliament days with their place** (exists: put in by itself; new: another place can be chosen).
6. **The way there, asked with the Parliament days**: flight, train or car; a photo or PDF of the ticket (new); flight
   times, number, PNR (exist for each programme).
7. **No ticket yet**: with Parliament days only, a reminder that no ticket is there, with "add it" and "not needed".
8. **The flight on the schedule**: when to leave, when it flies, when it lands (questions before a flight exist).
9. **"Landed?"** asked at the landing time; the member can mark it.
10. **The car at the other end**: arranged by who runs the office there; its driver, personal or somebody else, with name
    and phone (exists: "who picks up"). After landing a call button for that driver, and a way for the driver to call the
    member.

11. **One person in charge of each office** (said later the same day): normally a PA, chosen from the people list, on the
    office's page as well as on the person's page; it can be changed, and one person may have more than one office. Going
    to Delhi, the one in charge there gets the messages ("coming on this day, please arrange"); on the way back the one
    in charge here. Exists: "Main contact there", one for each office, chosen on the person's page only, one office for
    each person, shown with a call button; no message goes to them.
12. **Everything linked**: a study of which parts follow each other and which do not (asked for; runs separately).

## Suggested with it: the owner said yes to all five (26 Dec 2026)

- The return ticket asked for with the way there.
- A flight that is late: the new time typed once, and everything after it is worked out again.
- The day before the flight: "nobody picks up yet" when it is empty.
- Web check-in reminder the day before.
- Parliament days taken away or changed while a ticket is there: said at once.

## Decided by the owner (26 Dec 2026)

- The picking-up driver gets a link that works for that day only, sent by the office on WhatsApp, with the landing time,
  the place and a call button. Phones never go to Telegram.

Live flight status is a paid service: not planned; times are typed.

## What the study of the links found (26 Dec 2026; read from the code, not run)

Inside one day in one city the parts follow each other. The links break when the member changes city, when a programme
is moved or deleted, and when a person is switched off.

| # | Missing link | Fix |
|---|---|---|
| 1 | Flights and trains are not in the morning schedule, on Today or on the day's page (`day-ways.ts`) | Show each on its own date |
| 2 | Once "left" is marked a flight counts as landed at its planned time (`where.ts`) | "Should have landed" until somebody says so |
| 3 | Who picks up and the office there are told nothing | Messages, below |
| 4 | Postponing leaves the work link and the open promises on the old programme; the ticket is not mentioned; deleting takes the ticket with it | Move work and promises; list tickets and stays before saving |
| 5 | Nights are worked out without looking at tickets (`stays.ts`) | A night follows the last journey |
| 6 | Somebody switched off stays driver, pickup or contact on coming trips | List their coming duties; a red mark afterwards |
| 7 | The day's driver and car are carried on by date only, also to another city (`day-crew.ts`) | Driver and car stop at the flight; people along go on |
| 8 | One "left"/"arrived" for a whole journey | Marks on each part |
| 9 | "Leave" is asked a fixed 150 minutes before a flight, without the road to the airport | Add the road time |
| 10 | An unanswered question is asked once only | Asked again, then the PA |
| 11 | A car with a paper that is over can be chosen without a word | Warn, do not block |

**Design.** A `Journey` of its own (out or back, from and to which office, legs, tickets, people), not owned by one
sitting: deleting the first day must not take the week's ticket. The programme's trip keeps the road part. Each leg has
its own left, landed, new time, cancelled and ticket file.
**In charge.** `member_bases.inChargeId` (one for each office, one person may have several), filled once from "main
contact". A journey belongs to both ends: the office there for the way out, the office here for the way back. One message
for a visit, not for each sitting day. Private programmes never. Nobody in charge: the PAs.

**Order.** 1 repair the links (4, 6, 7, 11) · 2 person in charge · 3 who is along today · 4 the journey with tickets,
on the schedule, nights follow it · 5 "no ticket yet" · 6 leave, landed, late, cancelled · 7 messages to the offices ·
8 the one-day WhatsApp link · 9 asked again, then the PA · 10 live location · 11 clearing the chat.

## A train between two programmes of one day (asked 26 Dec 2026)

Example: an opening at Chavara, then a conference in Kozhikode by train. Exists: Travel of the later programme → "Add a
flight or train" (from, to, times, number, ticket, who picks up); its times count in the clash check. Missing: the
schedule shows no way at all between the two then (`waysOf` leaves out trips with legs), stations are plain text, so the
road to the station and from the other one is not worked out.

Design (part of the journey of step 4; order of the owner's day, not only Parliament):
- On the way between two programmes, one tap asks "How do we go?": car, train, flight. The app offers it by itself when
  the road takes 3 hours or more, or cannot be made in time (`LONG_ROAD_MIN`). Advice only.
- A station or airport is a place on the map, chosen from the list or searched. The road parts come from the same
  estimate as every way: programme → station, station → programme.
- On the line, in place of the one car: car to the station with "leave at", train with its times and number, car at the
  other end with driver. "Leave at" = departure, less the time to be at the station (train 30 minutes, flight 2 hours;
  Settings), less the road.
- Two cars: the one that brings them ends at the station; the one there has its own driver and vehicle, and a phone.
- Clash both ways: the first programme may last too long for the train, the train may come too late for the second.
  "Running late" says "the train may be missed" while there is still time.
- Marks and questions by part: left, got on, arrived at the station, arrived at the programme.
- The constituency car never goes ahead by road (owner): it ends at the station. The car there is arranged by the
  organisers or by the office: next section.
- Night train: the night is "travelling". Return: asked for with the way there.
- Live running status of trains: no free official service; the new time is typed once.

## "Vehicle there": the car at the other end (owner, 26 Dec 2026)

One section for every arrival by train or flight, the same for Kozhikode and Delhi.
- **Who arranges it:** the organisers, our office there (the person in charge), or we ourselves.
- **Kept:** driver's name and phone, vehicle and number, where they wait (exit, gate), who arranged it with their phone.
  Phones sealed. From the people list or typed.
- **State:** not arranged (red) → asked for → arranged (green). For "until when": only to the place, or the whole time
  there, also the way back to the station.
- **Getting the details:** typed by the office, or a link sent on WhatsApp that the organisers or the office there fill in
  themselves (as the organiser link works: ends by itself, nothing else is seen). The office confirms what was sent.
- **Reminders while not arranged:** when the ticket is saved, two days before, the evening before; to the PA, and to the
  person in charge when our office arranges it.
- **To the driver there:** the one-day link: arrival time, station and coach or terminal, whom to call, map of the place.
  A new arrival time shows in it by itself.
- **On arrival:** "arrived?" to the person along; once said, a call button for that driver stands first on Today. "Has the
  car come?": no → call the driver, call who arranged it, choose another.
- Changed or called off: who arranged it is to be told; the app shows the call and WhatsApp buttons for it.
