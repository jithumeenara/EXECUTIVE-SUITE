import type { MascotFacts, MascotWho } from "@/lib/mascot";

// What cannot wait (owner, 1 Jan 2027): only then the mascot comes on any page of the app. Three things and no
// other: late to leave, late on the road, and the time to leave for a flight or train is over. Pure.

/** A few minutes are no emergency. */
export const LEAVE_LATE_MIN = 5;
export const ROAD_LATE_MIN = 10;
/** It became worse: told once more. */
const WORSE_MIN = 30;

export interface Urgent {
  what: "leave" | "road" | "leg";
  /** 0 at first, 1 once it is much later. */
  band: 0 | 1;
  /** The same facts with nothing but this in them: what the mascot then does and says is about it alone. */
  facts: MascotFacts;
}

const MIN = 60_000;

/** `gone`: they have left for the flight or train of the facts already, or nobody can say so. */
export function urgentOf(f: MascotFacts, who: Pick<MascotWho, "trip" | "leg">, gone = false): Urgent | null {
  const since = (d: Date) => (f.now.getTime() - d.getTime()) / MIN;
  const band = (min: number): 0 | 1 => (min >= WORSE_MIN ? 1 : 0);
  // Whoever is at the wheel looks at the road.
  if (f.going && who.trip === "driver") return null;
  const l = f.leg;
  if (l && !gone && l.mode !== "car" && (l.state === "ahead" || l.state === "unsaid") && l.leaveBy && l.departsAt > f.now && since(l.leaveBy) >= LEAVE_LATE_MIN)
    return { what: "leg", band: band(since(l.leaveBy)), facts: { ...f, next: null, on: false, arrived: false, going: false, pause: null, there: null, late: 0, leave: null } };
  const open = !!f.next && !f.next.hidden;
  if (open && f.going && !f.pause && f.late >= ROAD_LATE_MIN) return { what: "road", band: band(f.late), facts: { ...f, leg: null } };
  if (open && !f.on && !f.going && f.leave && since(f.leave) >= LEAVE_LATE_MIN) return { what: "leave", band: band(since(f.leave)), facts: { ...f, leg: null } };
  return null;
}
