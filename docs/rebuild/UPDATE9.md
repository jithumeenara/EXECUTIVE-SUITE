# Update 9: the usual car, the car there, breaks (owner, 27 Dec 2026)

Final, after two rounds of logical check by two reviewers who questioned each other's points. What the owner asked, in his words turned into rules, then how it is built.

## Asked

1. The usual car and its driver are there by themselves at the start of a day. The person along is never put there by itself.
2. Beside "the day starts from", two small icons: the car (car and driver) and the people going along. A change is for the
   whole day. The same two inside every programme, since people change cars half-way: "from here on" or "only here".
3. Where the driver or car changes half-way, the day's line says so in one short line. No change: nothing is said.
4. After a train or flight, also inside Kerala, the car arranged there is in the plan by itself, until the way back. Home
   again: the usual car. Not arranged: a red "no car yet" that opens the place to add it. A long way by the own car keeps it.
5. A small cup on the way between two programmes: meal, tea or rest, 15/30/45/60 minutes or another number, and a place if
   wanted. The time to leave comes earlier by it. It does not fit: so many minutes are missing. No programme is ever moved.
6. A break taken on the way without a plan: the same cup in the app, or on Telegram. "Arrived?" is asked later by it, and
   "running late" goes only when the next one is really late. Nobody says it: nothing is asked.
7. The day before: no 30 free minutes between 12:30 and 2:30 is said in one line on the day's page.
8. Two faults on the day's line: the green mark covers the car icon; "arrived at" is cut off.

## A. Which car

**Choices are kept by themselves, not on programmes** (`car_choices`): from when, until when, at home or `away`, one programme alone or not, and what:
from the list (driver, vehicle), another car (in words), no car from us, or "as usual".
- Day row: "today" (the whole day) or "until <date>" (a stand-in, only at home; it can be stopped). Programme: "from here on" (to the end of the day) or "only here".
  A private programme has only "only here".
- A programme called off takes no choice with it. A choice made at a programme that is still on that day counts from its time now. "Only here" of one that left the day is ignored.

**The rule** (`src/lib/day-cars.ts`, pure), for the drive that STARTS each trip:
1. Begun (left or arrived marked, or the time to be there is past): it stays as it is, unless "only here" was chosen for it.
2. "Only here". 3. Of the choices that cover its time on the same side (home or away): one of a single day before one "until a date", then the newest.
   With somebody or something switched off meanwhile it is skipped. 4. At home the usual car and driver (`vehicles.usual`; none marked and one in use: that one).
   Away the ticket's car when it stays there, else only for the first programme.
5. By road 15 hours or more from home without a ticket: no car, and nothing is said.
- Private: its own "only here", else nothing; it neither gives nor takes. A ticket of a private one: the open programmes after it have no car unless one was chosen.

**At home or away**, worked out fresh each time. Home is the place the days usually start from. Flights and trains not called off, in order:
- arrives nearer home than it left and within 150 km of home, or at the same station the stay was begun from: home. Otherwise away.
- away ends also with the first open programme nearer home than that arrival.
- a programme without a place stays where the one before it was. A station not on the map: away. No home on the map: away ends with the day of arrival.

**Written down** by one function (`settleCars`), after every change in a transaction of its own under one advisory lock, and by the worker before the alerts every
minute (safety net): `trips.driverId`, `vehicleId`, `carChoiceId`, `rideLegId`. Only where something differs; no version, no history line (the choice has its own).
`saveTrip`, `carryCrew` and `inheritCrew` keep only the people going along and the rest of the travel.
- A ticket's car stays the whole time unless "only to the place" is ticked. "Not arranged" is said in the ticket's row only.
- A way home by flight or train: the car at home fetches them; "not arranged" is not said or asked.
- Rows that exist: a coming trip whose driver or vehicle is not the usual one becomes "only here"; the others follow the rule.

## B. Breaks

On the trip TO a programme: planned minutes (5 to 180), kind (meal, tea, rest), a place if wanted, on the way or before they leave; and apart from it the minutes really taken.
The clash engine and the road minutes do not know it: a planned break can never make a clash, a "too far" or a "running late".
- Planned on the way: leave at = time to be there − 15 − road − break, not before the programme before it ends (`leaveWithBreak`). Before leaving: leave at stays.
- Free time between the two less than road + break: "N minutes short for the break", when it is saved and on the way row. No red mark.
- Really taken (the cup after "left", in the app or on Telegram: "A break" under "left", then 15, 30, 45 or 60): counts in full for "arrived?", running late and the green mark, in place of the planned one.
  While it lasts only "take back" is offered; once it is over another one adds. "Left" taken back clears it.
- An open "arrived?" moves with it (`putOffArrived`): not sent yet, its time moves; sent, it is settled and asked again later.
- Also on the way to the first programme (breakfast). Not with a flight or train there: kept, not counted. Not after "arrived". Moved to another day: it goes.

## C. Lunch line

Today until 12:30 and days ahead, on the day's page only, quiet: less than 30 minutes free in one piece between 12:30 and 2:30, all roads known, no sitting,
wedding, function or private programme in that time, and no meal break that day.

## D. Screens

- The row "the day starts from" gets two small icons, car and people; each opens its own sheet. The programme's page has the same two at the top of it.
- The day's line: "from here: Rajan" only when the car or driver differs from the programme before it (private ones and those without a car skipped).
- The travel sheet keeps where the day starts, distance and time.
- The green mark stands beside the car icon, not on it; "arrived at" is not cut off.

Left out on purpose: a break after the last programme, a question whether they had lunch, a new alert for a missing car, the car of the evening before a night away
(choose it "until <date>").
