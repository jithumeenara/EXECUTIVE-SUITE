// Pure: the month grid, weeks and the dots of a day (calendar.html). Dates are IST day keys
// ("YYYY-MM-DD"); weeks start on Sunday, as in the prototype.
import type { Status } from "@/components/ui/status";
import { addDaysKey, parseDateKey } from "@/lib/time";

export const weekday = (key: string) => parseDateKey(key)!.getUTCDay();

/** "2026-12" for a day key, and the month after or before. */
export const monthOf = (key: string) => key.slice(0, 7);
export function addMonths(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + n, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}
export const isMonth = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v) && Number(v.slice(0, 4)) >= 2000 && Number(v.slice(0, 4)) <= 2100;

/** The Sunday that starts the week of this day. */
export const weekStart = (key: string) => addDaysKey(key, -weekday(key));
export const weekDays = (start: string) => Array.from({ length: 7 }, (_, i) => addDaysKey(start, i));

/** Rows of seven cells; days outside the month are null. */
export function monthGrid(month: string): (string | null)[][] {
  const first = `${month}-01`;
  const lead = weekday(first);
  const days: (string | null)[] = Array.from({ length: lead }, () => null);
  for (let k = first; monthOf(k) === month; k = addDaysKey(k, 1)) days.push(k);
  while (days.length % 7) days.push(null);
  const rows: (string | null)[][] = [];
  for (let i = 0; i < days.length; i += 7) rows.push(days.slice(i, i + 7));
  return rows;
}

/** Up to three dots for a day, in time order (calendar month, week strip). */
export const dayDots = (statuses: Status[]) => statuses.slice(0, 3);
