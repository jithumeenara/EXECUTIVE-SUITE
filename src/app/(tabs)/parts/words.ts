import type { Dictionary } from "@/i18n/dictionaries/en";
import { clock12, dayPart, fmt } from "@/i18n/format";
import { addDaysKey, todayKey } from "@/lib/time";
import type { SampleProgramme } from "./sample";

/** The status line of a programme card: "മാറ്റിവെച്ചു → 29/12", "പങ്കെടുത്തില്ല", … */
export function statusText(t: Dictionary, p: SampleProgramme): string {
  if (p.status === "put" && p.to) return fmt(t.statusShort.postponedTo, { date: p.to });
  if (p.status === "no") return t.statusShort.notAttended;
  return t.status[p.status];
}

export function timeParts(t: Dictionary, hhmm: string) {
  return { time: clock12(hhmm), part: t.dayPart[dayPart(hhmm)] };
}

/** "24/12/2026" and the weekday for a day counted from today (IST). */
export function dayLabel(t: Dictionary, offset: number) {
  const key = addDaysKey(todayKey(), offset);
  const [y, m, d] = key.split("-");
  return { key, date: `${d}/${m}/${y}`, short: `${d}/${m}`, weekday: t.days[new Date(Date.UTC(+y, +m - 1, +d)).getUTCDay()] };
}
