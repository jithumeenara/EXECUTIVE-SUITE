// How late the rest of today gets (owner, 26 Dec 2026). Pure. It starts only from what somebody
// marked ("left", "arrived", "left from there"), never from the clock alone, and nothing official is
// changed. Where the travel time is not known nothing is said.
import { GRACE_MIN } from "./on-time";

export interface DelayStop {
  id: string;
  /** When they have to be there. */
  due: Date;
  startsAt: Date;
  endsAt: Date;
  /** Its end was typed (a sitting): starting late does not make it longer. */
  fixedEnd: boolean;
  departedAt: Date | null;
  arrivedAt: Date | null;
  overAt: Date | null;
  /** The way there in minutes; null: not known. */
  minutes: number | null;
  /** When its last flight or train arrives. */
  landing: Date | null;
}

export interface Delay {
  /** When they may be there. */
  expected: Date;
  /** Whole minutes after the time to be there. */
  late: number;
  cause: { mark: "left" | "arrived" | "over"; stopId: string; at: Date };
}

const MIN = 60_000;

/** The programmes still ahead that will be reached late, in the order of the day. */
export function delaysOf(stops: readonly DelayStop[]): Map<string, Delay> {
  const out = new Map<string, Delay>();
  // When the one before lets them go, if a mark moved that.
  let free: { at: number; cause: Delay["cause"] } | null = null;
  for (const s of [...stops].sort((a, b) => a.due.getTime() - b.due.getTime())) {
    let there: number | null = null;
    let cause: Delay["cause"] | null = null;
    if (s.arrivedAt) {
      there = s.arrivedAt.getTime();
      cause = { mark: "arrived", stopId: s.id, at: s.arrivedAt };
    } else if (s.departedAt) {
      cause = { mark: "left", stopId: s.id, at: s.departedAt };
      there = s.landing ? s.landing.getTime() : s.minutes === null ? null : s.departedAt.getTime() + s.minutes * MIN;
    } else if (free && !s.landing && s.minutes !== null) {
      cause = free.cause;
      there = free.at + s.minutes * MIN;
    }
    const late: number = there === null ? 0 : Math.floor((there - s.due.getTime()) / MIN);
    if (there !== null && cause && late > GRACE_MIN && !s.arrivedAt && !s.overAt) out.set(s.id, { expected: new Date(there), late, cause });
    if (s.overAt) free = { at: s.overAt.getTime(), cause: { mark: "over", stopId: s.id, at: s.overAt } };
    else if (there !== null && cause && late > GRACE_MIN)
      // It lasts as long as planned, from when they are there.
      free = { at: s.fixedEnd ? Math.max(s.endsAt.getTime(), there) : Math.max(there, s.startsAt.getTime()) + (s.endsAt.getTime() - s.startsAt.getTime()), cause };
    else free = null;
  }
  return out;
}
