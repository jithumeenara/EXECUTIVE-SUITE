// A break on the way to a programme (owner, 27 Dec 2026; UPDATE9, B). Pure. The clash check and the road
// minutes do not know it: only when to leave, how much is missing, and, once it was really taken, when they
// will be there. A planned one never makes anybody late.

export const BREAK_KINDS = ["meal", "tea", "rest"] as const;
export type BreakKind = (typeof BREAK_KINDS)[number];
export const isBreakKind = (v: unknown): v is BreakKind => typeof v === "string" && (BREAK_KINDS as readonly string[]).includes(v);
/** The buttons; another number can be typed in the app. */
export const BREAK_LENGTHS = [15, 30, 45, 60] as const;
export const BREAK_MIN = 5;
export const BREAK_MAX = 180;
/** All breaks of one way together. */
export const TAKEN_MAX = 600;

export interface Break {
  minutes: number | null;
  kind: string | null;
  place?: string | null;
  /** On the way; else before they leave, which does not change when to leave. */
  onWay: boolean;
  taken: number | null;
  until: Date | null;
}
const MIN = 60_000;
/** The columns of a trip a break is read from. */
export const BREAK = { breakMinutes: true, breakKind: true, breakPlace: true, breakOnWay: true, breakTaken: true, breakUntil: true } as const;

/** The columns of a trip as a break; null when there is none, or a flight or train is the way. */
export function breakOf(t: { breakMinutes: number | null; breakKind: string | null; breakPlace?: string | null; breakOnWay: boolean; breakTaken: number | null; breakUntil: Date | null } | null | undefined, byTicket = false): Break | null {
  if (!t || byTicket || (t.breakMinutes === null && t.breakTaken === null)) return null;
  return { minutes: t.breakMinutes, kind: t.breakKind, place: t.breakPlace ?? null, onWay: t.breakOnWay, taken: t.breakTaken, until: t.breakUntil };
}

/** When to leave with a planned break on the way: earlier by it, but not before the programme before it ends. */
export function leaveWithBreak(leaveBy: Date | null, b: Break | null, before: Date | null): Date | null {
  if (!leaveBy || !b?.minutes || !b.onWay) return leaveBy;
  const early = new Date(leaveBy.getTime() - b.minutes * MIN);
  if (!before || early >= before) return early;
  return before < leaveBy ? before : leaveBy;
}

/** So many minutes are missing for the break between the two programmes; 0: it fits, or it is not known. */
export function breakShort(b: Break | null, available: number | null, road: number | null): number {
  if (!b?.minutes || b.taken !== null || available === null || road === null) return 0;
  return Math.max(0, Math.min(b.minutes, b.minutes + road - available));
}

/** When they are there after leaving: the road, and the minutes of a break that was really taken. */
export const thereAt = (left: Date, road: number, taken: number | null | undefined) => new Date(left.getTime() + (road + (taken ?? 0)) * MIN);

/** The one they are in was a mistake: the ones before it stay. Null: there was no other. `last`: its minutes. */
export function undoBreak(b: Pick<Break, "taken"> | null, last: number | null, now: Date): { taken: number; until: Date } | null {
  const taken = (b?.taken ?? 0) - (last ?? b?.taken ?? 0);
  return taken > 0 ? { taken, until: now } : null;
}

/** One more break said on the way: the first takes the place of the planned one, a later one adds. Null: one is still going on. */
export function takeBreak(b: Pick<Break, "taken" | "until"> | null, minutes: number, now: Date): { taken: number; until: Date } | null {
  if (b?.taken && b.until && b.until > now) return null;
  const taken = (b?.taken ?? 0) + minutes;
  return taken > TAKEN_MAX ? null : { taken, until: new Date(now.getTime() + minutes * MIN) };
}

/** The longest free time in one piece between `from` and `to`, with these times taken. In minutes. */
export function longestFree(from: number, to: number, busy: readonly (readonly [number, number])[]): number {
  let [at, best] = [from, 0];
  for (const [a, b] of [...busy].sort((x, y) => x[0] - y[0])) {
    best = Math.max(best, Math.min(a, to) - at);
    at = Math.max(at, b);
  }
  return Math.max(0, Math.round(Math.max(best, to - at) / MIN));
}
/** From when to when a break for lunch is looked for (IST), and how much of it has to be free. */
export const LUNCH = { from: "12:30", to: "14:30", min: 30 } as const;
