# Update 8 (owner, 26 Dec 2026)

Starts after update 7 is on the VPS. Failing test first for every point of A.

## A. The time check: faults found on 26 Dec 2026 (all tried on the real engine or read from the live day)

1. **"Leave at" without its date.** Parliament 28/12 11:00 from Home showed "leave at 11:20 AM": that is 26/12 (47 h 25 min
   by car + 15 min). Another day than the programme's: the date is always said (day line, programme page, Today, alerts,
   day sheet, the texts of a clash).
2. **The first programme of a day is never checked.** `analyseDay` looks inside one day only. Check it against the last
   live programme before it, on whatever day: its end + travel must fit, else the same warning on saving and the red "!".
3. **Far by car.** 15 hours or more by road: no "leave at"; "Too far by car. Add a flight or train", straight to the
   ticket. A flight or train on the programme or the day answers it. No works "on the way" are offered there.
4. **After a long one with a stop inside it** (Parliament 11 to 6, a stop at 1, then 6:10 two hours away): travel is
   worked out from the stop, not from the one that ends last. No warning, and "leave at" falls inside the sitting.
5. **Left early or late.** "Left from there" is marked but the check goes on with the planned end: a false clash.
6. **Typed km or minutes** stay with a programme when another one is put before it, so they count for another road.

Right already: overlaps, travel between two programmes of a day, 15 minutes to spare, the asked time, flights and trains,
and a place that is not known (never said to be fine).

Also: the "Add" button of a work on the way is broken over two lines on a phone.

## B. Edit a whole session at once

The hours of all days together, some days left out, longer or ended earlier. Past days and days with a ticket are never
changed without asking.

## C. "Leave at 10:40 and you make it" (owner chose this on 26 Dec 2026, instead of asking for a length)

One hour stays what is counted; the programme form does not ask for a length. Only where a programme cannot be reached in
time (the message on saving, the red "!" on the day) the app turns it round:

- "To be at <next> in time, leave <this one> at 10:40. That is 40 minutes there; I counted 1 hour."
- **"40 minutes are enough, leave at 10:40"**: kept on the one before as its end, checked again at once, in the history.
  Those going along get "Time to leave" before it. The mark goes, because the day fits.
- **"No, more is needed"**: says how late it gets, with the ways on: change the time of the next one, or call its organisers.
- No time left there at all, or too far: the question is not asked; it says that a time has to be changed.
- Said by the office and counted by the app are told apart; it can be changed from the same place. A sitting keeps its
  typed end. An official start time is never changed by the app.

Later, not now: learning the usual length of a type from "arrived" and "left from there" (needs at least 5 of a type).

## Also (owner's report, 26 Dec 2026, 22:02)

No "good morning" at night, and messages counted in days wait for the morning.

## D. After the release

One agent looks very deeply into everything of updates 5, 6, 7 and 8 (logic, screens, security), not into the older phases:
real days with many programmes, late and early, one put in between; a week in Parliament with a flight, nights, the vehicle
there and the way back; journeys over midnight (also live location); marks and corrections that agree in the app, Telegram
and the reports. Every fault is first shown by a test.

Known already (found 26 Dec 2026, 23:30): "running late" stops at midnight, so a programme after twelve is not counted
from a mark made before it (`todays` in `src/server/delays.ts`). Live location over midnight was put right in update 8.
The assumed end of a programme never goes past midnight either: "10 minutes more" does nothing for one that began before twelve
and is still going on after it (`lockForLonger`, `assumedEnd`).
