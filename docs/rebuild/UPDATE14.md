# Update 14 (asked and built 30 Dec 2026; DECISIONS 133 to 140)

1. **Chemban on the dashboard:** a red squirrel with a white scarf, drawn in code (no picture file, no library). It does
   and says what is marked: in the office, late, driving, a break, at a conference, in the House, at a wedding or
   birthday, a quiet visit, bag packed, flight, train, asleep. It talks word by word in a bubble at the top, its eyes
   follow the finger, a tap gets an answer.
2. **It names the programme**, and the places of the flight or train as they stand on the ticket.
3. **It knows who reads it:** the member, the driver of this trip, who goes along, who fetches them, who works in Delhi or
   the town they go to, the office leader, the others. Each hears what is theirs to do.
4. **Free time:** a greeting, the meal of the hour, rest, and a joke now and then.
5. **The dashboard around it:** greeting and clock in one row, the picture, today's count; then what waits, the next
   programme and who is along; then the week and punctuality, the fund, the counts. **Switched off, the dashboard is the
   one of before.**
6. **On or off:** each login under Settings. **Who may have it:** the Global Admin, Settings, one tick for each login.
7. **Another word for the member** than Sir or Madam: Settings, the form of the member, "Another word".

Rules: `src/lib/mascot.ts`, `src/lib/honorific.ts` (pure); who reads it: `mascotWho` in `src/server/mascot.ts`.
Drawing: `src/components/mascot/art.ts`. Movement and talk: `stage.tsx`, `mascot.css`.
