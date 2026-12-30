// A word after "arrived" and "left" (owner, 27 Dec 2026): praise when in time, and kindly what it means for
// the next one when not. Pure. It starts only from what somebody marked; nothing official is changed.

/** Under so many minutes early or late nothing is said. */
export const GREET_MIN = 5;
/** Told so long after the tap, so that a corrected mark is never told. */
export const GREET_WAIT_MIN = 2;
/** A time further than this from the tap was filled in later: not told. Nor is one this long after its tap. */
export const GREET_OLD_MIN = 15;
/** It is not told after this long (quiet hours, no connection). */
export const GREET_FOR_MIN = 30;
/** With less than this left at a programme, nobody is told to leave it by then. */
export const STAY_MIN = 10;

export const GREET_CASES = ["early", "late", "lateTime", "lateLeave", "lateHurry", "leftOk", "leftLate"] as const;
export type GreetCase = (typeof GREET_CASES)[number];
export interface Greet {
  c: GreetCase;
  /** Minutes early or late; 0 for "left on time". */
  n: number;
  /** When to leave for the next one, or when they may be there. */
  at: Date | null;
}

const MIN = 60_000;
const whole = (ms: number) => Math.floor(ms / MIN);

/** For these the office leader and the people with the member are asked to remind. */
export const isLateCase = (c: string) => c !== "early" && c !== "leftOk";
/** Only these say what a "running late" message would: the two become one. */
export const mergesLate = (c: GreetCase) => c === "lateLeave" || c === "lateHurry" || c === "leftLate";

export function arrivedGreet(x: {
  due: Date;
  arrivedAt: Date;
  /** How long it lasts from then, as planned. */
  plannedEnd: Date;
  /** When to leave here for the next one; null: none that may be spoken of, or not known. */
  nextLeave: Date | null;
  /** "Running late" is said about the next one because of this arrival. */
  delayed: boolean;
}): Greet | null {
  const late = whole(x.arrivedAt.getTime() - x.due.getTime());
  const early = whole(x.due.getTime() - x.arrivedAt.getTime());
  if (early >= GREET_MIN) return { c: "early", n: early, at: null };
  if (late < GREET_MIN) return null;
  if (!x.nextLeave) return { c: x.delayed ? "lateHurry" : "late", n: late, at: null };
  if (!x.delayed && x.nextLeave >= x.plannedEnd) return { c: "lateTime", n: late, at: null };
  return x.nextLeave.getTime() - x.arrivedAt.getTime() >= STAY_MIN * MIN ? { c: "lateLeave", n: late, at: x.nextLeave } : { c: "lateHurry", n: late, at: null };
}

export function leftGreet(x: { due: Date; leftAt: Date; /** When to leave for it; null: not known. */ leaveBy: Date | null; /** The way there with a break taken, in minutes. */ minutes: number | null }): Greet | null {
  if (!x.leaveBy || x.minutes === null) return null;
  const there = new Date(x.leftAt.getTime() + x.minutes * MIN);
  const late = whole(there.getTime() - x.due.getTime());
  const after = whole(x.leftAt.getTime() - x.leaveBy.getTime());
  if (after < GREET_MIN) return late < GREET_MIN ? { c: "leftOk", n: 0, at: there } : null;
  return late >= GREET_MIN ? { c: "leftLate", n: late, at: there } : null;
}

export interface MarkRow {
  entityId: string | null;
  action: string;
  after: unknown;
  createdAt: Date;
}

/** When this time was tapped, from the history; null: nobody did (nothing is said then). */
export function tappedAt(rows: readonly MarkRow[], programmeId: string, step: "left" | "arrived", mark: Date): Date | null {
  const iso = mark.toISOString();
  let out: Date | null = null;
  for (const r of rows) {
    if (r.entityId !== programmeId) continue;
    const a = (r.after ?? {}) as Record<string, unknown>;
    const said = r.action === `trip.${step}` ? a.at : r.action === "trip.times" ? a[step] : null;
    if (said === iso && (!out || r.createdAt > out)) out = r.createdAt;
  }
  return out;
}

/** "wait": too soon after the tap; "old": filled in later, or told too long ago. */
export function greetTime(tapped: Date, mark: Date, now: Date): "wait" | "now" | "old" {
  if (Math.abs(tapped.getTime() - mark.getTime()) > GREET_OLD_MIN * MIN) return "old";
  if (now.getTime() - tapped.getTime() > GREET_OLD_MIN * MIN) return "old";
  return now.getTime() - tapped.getTime() < GREET_WAIT_MIN * MIN ? "wait" : "now";
}

/** Which of several wordings: the same one for the same programme and case every time. */
export function variantOf(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 997;
}
