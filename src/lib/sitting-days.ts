// The days of a session of the house and the hours of each (owner, 26 Dec 2026). Pure: the form
// lists the same days as the server adds.
import { isWeekend } from "./day-states";
import { MAX_DELHI_DAYS } from "./where-now";
import { addDaysKey, parseDateKey } from "./time";

/** The days from the first to the last; a session leaves out Saturdays and Sundays, one day chosen by itself may be one. */
export function sittingDays(from: string, until: string, weekdays: boolean): string[] {
  if (!parseDateKey(from) || !parseDateKey(until) || until < from || until > addDaysKey(from, MAX_DELHI_DAYS - 1)) return [];
  const days: string[] = [];
  for (let d = from; d <= until; d = addDaysKey(d, 1)) if (!(weekdays && until > from) || !isWeekend(d)) days.push(d);
  return days;
}

export interface Hours {
  start: string;
  end: string;
}
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
type Wrong = { ok: false; say: "timeMissing" | "endFirst"; fields: string[] };

/** The hours of every day: the usual ones, or the day's own where the form has "time-<day>" and "end-<day>". */
export function hoursOf(days: readonly string[], read: (name: string) => string | null): { ok: true; hours: Map<string, Hours> } | Wrong {
  const hours = new Map<string, Hours>();
  const one = (a: string, b: string): Hours | Wrong => {
    const [start, end] = [read(a) ?? "", read(b) ?? ""];
    if (!CLOCK.test(start)) return { ok: false, say: "timeMissing", fields: [a] };
    if (!CLOCK.test(end)) return { ok: false, say: "timeMissing", fields: [b] };
    return end <= start ? { ok: false, say: "endFirst", fields: [b] } : { start, end };
  };
  const usual = one("time", "end");
  if ("ok" in usual) return usual;
  for (const d of days) {
    const own = read(`time-${d}`) !== null || read(`end-${d}`) !== null;
    const h = own ? one(`time-${d}`, `end-${d}`) : usual;
    if ("ok" in h) return h;
    hours.set(d, h);
  }
  return { ok: true, hours };
}
