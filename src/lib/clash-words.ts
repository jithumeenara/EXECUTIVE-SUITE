import type { ClashWords } from "@/components/ui/clash-mark";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import type { DayClash } from "./day-clash";
import { durationText } from "./issue-text";
import { istDateKey } from "./time";
import { timeOn } from "./when-words";

/** "To be at B in time, leave A at 10:40. That is 40 minutes there; I counted 1 hour." and its button. */
export function enoughWords(t: Dictionary, locale: Locale, c: { leaveAt: Date; there?: number; counted?: number; due: Date }, a: string, b: string): { say: string; yes: string } {
  const v = { a, b, time: timeOn(c.leaveAt, istDateKey(c.due)), there: durationText(c.there ?? 0, locale), counted: durationText(c.counted ?? 0, locale) };
  return { say: fmt(t.gapMark.turn, v), yes: fmt(t.gapMark.enough, v) };
}

/** The words of the red "!" before a programme. With a private one on either side only that there is too little time: no hours, for they would tell when and how far off it is (DECISIONS 31). */
export function clashWords(t: Dictionary, locale: Locale, c: DayClash | undefined, list: readonly { id: string; title: string; kind: string; hidden: boolean }[], now = new Date()): ClashWords | null {
  if (!c) return null;
  const w = t.gapMark;
  // The one before may be on another day than the list.
  const of = (id: string | null) => list.find((x) => x.id === id) ?? (id === c.fromId && c.from ? { ...c.from, hidden: c.from.kind === "private" } : undefined);
  const nameOf = (id: string | null) => {
    const p = of(id);
    return !p ? w.other : p.hidden ? t.prog.privateBusy : p.title;
  };
  const a = nameOf(c.fromId);
  const b = nameOf(c.toId);
  const secret = [c.fromId, c.toId].some((id) => id !== null && (of(id)?.kind ?? "private") === "private");
  const href = `/programmes/${c.toId}`;
  if (secret) return { label: fmt(w.open, { b }), late: w.tight, todo: w.look, why: [], href: of(c.toId)?.hidden === false ? href : undefined };
  const at = (d: Date) => timeOn(d, istDateKey(c.due));
  const ask = c.ask && c.fromId && c.leaveAt && c.leaveAt > now ? { ...enoughWords(t, locale, { ...c, leaveAt: c.leaveAt }, a, b), change: `${href}/edit`, values: { from: c.fromId, to: c.toId, until: c.leaveAt.toISOString() } } : undefined;
  return {
    label: fmt(w.open, { b }),
    late: fmt(w.late, { b, time: durationText(c.late, locale) }),
    todo: c.far ? w.far : c.leaveAt ? fmt(w.leave, { a, time: at(c.leaveAt) }) : w.noLeave,
    why: [c.until && c.fromId ? fmt(w.until, { a, time: at(c.until) }) : null, c.arrives ? fmt(w.arrives, { time: at(c.arrives) }) : null, fmt(w.due, { b, time: at(c.due) })].filter((x) => x !== null),
    href,
    ...(c.far ? { ticket: `${href}/trip?add=flight` } : {}),
    ...(ask ? { ask } : {}),
  };
}
