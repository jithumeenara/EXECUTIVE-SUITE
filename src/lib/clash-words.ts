import type { ClashWords } from "@/components/ui/clash-mark";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { clockWords, fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import type { DayClash } from "./day-clash";
import { durationText } from "./issue-text";
import { formatTime } from "./time";

/** The words of the red "!" before a programme. A private programme keeps its name to itself. */
export function clashWords(t: Dictionary, locale: Locale, c: DayClash | undefined, list: readonly { id: string; title: string; kind: string }[]): ClashWords | null {
  if (!c) return null;
  const w = t.gapMark;
  const nameOf = (id: string | null) => {
    const p = list.find((x) => x.id === id);
    return !p ? w.other : p.kind === "private" ? t.prog.privateBusy : p.title;
  };
  const a = nameOf(c.fromId);
  const b = nameOf(c.toId);
  const at = (d: Date) => clockWords(formatTime(d));
  return {
    label: fmt(w.open, { b }),
    late: fmt(w.late, { b, time: durationText(c.late, locale) }),
    todo: c.leaveAt ? fmt(w.leave, { a, time: at(c.leaveAt) }) : w.noLeave,
    why: [c.until && c.fromId ? fmt(w.until, { a, time: at(c.until) }) : null, c.arrives ? fmt(w.arrives, { time: at(c.arrives) }) : null, fmt(w.due, { b, time: at(c.due) })].filter((x) => x !== null),
    href: `/programmes/${c.toId}`,
  };
}
