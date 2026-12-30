// A break on the way to a programme (owner, 27 Dec 2026; UPDATE9, B). Pure. The clash check and the road
// minutes do not know it: only when to leave, how much is missing, and, once it was really taken, when they
// will be there. A planned one never makes anybody late.

export const BREAK_KINDS = ["meal", "tea", "rest"] as const;
export type BreakKind = (typeof BREAK_KINDS)[number];
/** What a break taken now can be for: "other" has words of its own, shown in the app only. */
export const BREAK_NOW = [...BREAK_KINDS, "other"] as const;
export type BreakNow = (typeof BREAK_NOW)[number];
export const isBreakNow = (v: unknown): v is BreakNow => typeof v === "string" && (BREAK_NOW as readonly string[]).includes(v);
export const BREAK_WORDS_MAX = 60;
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
  /** What the one they are in, or were in last, is for; null: nobody said. */
  now?: string | null;
  words?: string | null;
}
const MIN = 60_000;
/** The columns of a trip a break is read from. */
export const BREAK = { breakMinutes: true, breakKind: true, breakPlace: true, breakOnWay: true, breakTaken: true, breakUntil: true, breakNow: true, breakWords: true } as const;

/** The columns of a trip as a break; null when there is none, or a flight or train is the way. */
export function breakOf(t: { breakMinutes: number | null; breakKind: string | null; breakPlace?: string | null; breakOnWay: boolean; breakTaken: number | null; breakUntil: Date | null; breakNow?: string | null; breakWords?: string | null } | null | undefined, byTicket = false): Break | null {
  if (!t || byTicket || (t.breakMinutes === null && t.breakTaken === null)) return null;
  return { minutes: t.breakMinutes, kind: t.breakKind, place: t.breakPlace ?? null, onWay: t.breakOnWay, taken: t.breakTaken, until: t.breakUntil, now: t.breakNow ?? null, words: t.breakWords ?? null };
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

/** They go on earlier than said: only the minutes they really stopped count, five at least. `last`: the minutes said for this one. */
export function endBreak(b: Pick<Break, "taken" | "until"> | null, last: number | null, now: Date): { taken: number; last: number; until: Date } | null {
  if (!b?.taken || !b.until || b.until <= now) return null;
  const said = last ?? b.taken;
  const stopped = Math.min(said, Math.max(BREAK_MIN, Math.round((now.getTime() - (b.until.getTime() - said * MIN)) / MIN)));
  return { taken: b.taken - said + stopped, last: stopped, until: now };
}

/** When they would be there, and so many minutes after the time to be there, with one more break of `more` minutes from now on. Null: the road is not known. */
export function thereWith(w: { left: Date; road: number | null; taken: number | null; due: Date }, more: number, now: Date): { at: Date; late: number } | null {
  if (w.road === null) return null;
  const at = new Date(Math.max(thereAt(w.left, w.road, (w.taken ?? 0) + more).getTime(), now.getTime() + more * MIN));
  return { at, late: Math.max(0, Math.floor((at.getTime() - w.due.getTime()) / MIN)) };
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
