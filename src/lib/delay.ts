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
  /** Somebody said its end (`endKnown`): starting late does not make it longer. */
  fixedEnd: boolean;
  departedAt: Date | null;
  arrivedAt: Date | null;
  overAt: Date | null;
  /** The way there in minutes; null: not known. */
  minutes: number | null;
  /** Minutes of a break really taken on the way. */
  taken?: number | null;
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

interface Free {
  at: number;
  /** When it was to be over: a stop wholly inside it does not come after it. */
  end: number;
  cause: Delay["cause"];
}

/** The programmes still ahead that will be reached late, in the order of the day. */
export function delaysOf(stops: readonly DelayStop[]): Map<string, Delay> {
  const out = new Map<string, Delay>();
  // When the one before lets them go, if a mark moved that.
  let free: Free | null = null;
  for (const s of [...stops].sort((a, b) => a.due.getTime() - b.due.getTime())) {
    let there: number | null = null;
    let cause: Delay["cause"] | null = null;
    if (s.arrivedAt) {
      there = s.arrivedAt.getTime();
      cause = { mark: "arrived", stopId: s.id, at: s.arrivedAt };
    } else if (s.departedAt) {
      cause = { mark: "left", stopId: s.id, at: s.departedAt };
      there = s.landing ? s.landing.getTime() : s.minutes === null ? null : s.departedAt.getTime() + (s.minutes + (s.taken ?? 0)) * MIN;
    } else if (free && s.endsAt.getTime() > free.end && !s.landing && s.minutes !== null) {
      cause = free.cause;
      there = free.at + s.minutes * MIN;
    }
    const late: number = there === null ? 0 : Math.floor((there - s.due.getTime()) / MIN);
    if (there !== null && cause && late > GRACE_MIN && !s.arrivedAt && !s.overAt) out.set(s.id, { expected: new Date(there), late, cause });
    const old: Free | null = free;
    if (s.overAt) free = { at: s.overAt.getTime(), end: s.endsAt.getTime(), cause: { mark: "over", stopId: s.id, at: s.overAt } };
    else if (there !== null && cause && late > GRACE_MIN)
      // It lasts as long as planned, from when they are there.
      free = { at: s.fixedEnd ? Math.max(s.endsAt.getTime(), there) : Math.max(there, s.startsAt.getTime()) + (s.endsAt.getTime() - s.startsAt.getTime()), end: s.endsAt.getTime(), cause };
    else free = null;
    // A long one before it that let them go only after this one was to be over still counts.
    if (old && old.at > (free?.at ?? s.endsAt.getTime())) free = old;
  }
  return out;
}

/**
 * One message for each mark that makes the day late: its programmes still ahead, in order. The key names the
 * first programme the mark touched, also when that one is over by now: a programme that ends makes no new
 * message, one that is called off or moved does.
 */
export function lateMarks<T extends DelayStop>(stops: readonly T[], delays: ReadonlyMap<string, Delay>, now: Date): { key: string; ahead: T[] }[] {
  const byMark = new Map<string, T[]>();
  for (const s of [...stops].sort((a, b) => a.due.getTime() - b.due.getTime())) {
    const d = delays.get(s.id);
    if (!d) continue;
    const mark = `${d.cause.mark}:${d.cause.stopId}:${d.cause.at.toISOString().slice(0, 16)}`;
    byMark.set(mark, [...(byMark.get(mark) ?? []), s]);
  }
  return [...byMark].map(([mark, list]) => ({ key: `runningLate:${mark}:${list[0].id}`, ahead: list.filter((s) => s.endsAt > now) })).filter((m) => m.ahead.length > 0);
}
