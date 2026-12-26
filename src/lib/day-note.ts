// What the small moving pictures beside a programme say (owner, 26 Dec 2026). Pure.
import type { Dictionary } from "@/i18n/dictionaries/en";
import { clockWords, fmt, minutesText } from "@/i18n/format";
import type { Delay } from "./delay";
import { formatTime } from "./time";

export type DayNote = { kind: "late"; main: string; more: string; href: string } | { kind: "odd"; main: string; more: string; href: string; programmeId: string; shown: string };

const at = (d: Date) => clockWords(formatTime(d));

export function lateNote(t: Dictionary, id: string, d: Delay): DayNote {
  const w = t.trip;
  return { kind: "late", main: fmt(w.runsLate, { n: minutesText(d.late, w) ?? "" }), more: fmt(w.runsLateMore, { time: at(d.expected), due: at(new Date(d.expected.getTime() - d.late * 60_000)) }), href: `/programmes/${id}` };
}

export interface OddTrip {
  departedAt: Date;
  arrivedAt: Date;
  /** Minutes the way takes by the map or the office's own figure. */
  usual: number;
}

/** So short a way is not worth asking about. */
const ODD_FROM_MIN = 20;

/** Which two times a reason was given for. */
export const timesKey = (departedAt: Date, arrivedAt: Date) => `${departedAt.toISOString()}|${arrivedAt.toISOString()}`;

/** Marked as done in less than half of the time the way takes: one of the two marks may be wrong. Null when it may be right, or somebody gave a reason. */
export function oddTrip(x: { departedAt: Date | null; arrivedAt: Date | null; minutes: number | null; legs: boolean; reasonFor: string | null }): OddTrip | null {
  if (!x.departedAt || !x.arrivedAt || x.minutes === null || x.legs || x.minutes < ODD_FROM_MIN) return null;
  if (x.arrivedAt.getTime() - x.departedAt.getTime() >= (x.minutes / 2) * 60_000) return null;
  return x.reasonFor === timesKey(x.departedAt, x.arrivedAt) ? null : { departedAt: x.departedAt, arrivedAt: x.arrivedAt, usual: x.minutes };
}

export function oddNote(t: Dictionary, id: string, o: OddTrip): DayNote {
  const w = t.trip;
  const took = Math.round((o.arrivedAt.getTime() - o.departedAt.getTime()) / 60_000);
  return { kind: "odd", main: fmt(w.oddMain, { took: fmt(w.min, { n: took }), usual: minutesText(o.usual, w) ?? "" }), more: fmt(w.leftArrived, { a: at(o.departedAt), b: at(o.arrivedAt) }), href: `/programmes/${id}`, programmeId: id, shown: timesKey(o.departedAt, o.arrivedAt) };
}
