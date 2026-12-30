// Where a day starts (DECISIONS 28). Pure. A night belongs to the evening's date: whoever sleeps
// somewhere on the night of the 24th starts there on the 25th.
import { addDaysKey, parseDateKey } from "@/lib/time";

export const STAY_KINDS = ["home", "office", "away", "private"] as const;
export type StayKind = (typeof STAY_KINDS)[number];
/** "private": nobody is told where, and no place is kept (DECISIONS 128). */
export type BaseKind = Exclude<StayKind, "away" | "private">;
/** Where a day can be said to start: never from a private night. */
export type StartKind = Exclude<StayKind, "private">;
export const isBaseKind = (v: unknown): v is BaseKind => v === "home" || v === "office";
/** Homes and offices together, at most, and how long the name of one may be. */
export const MAX_BASES = 12;
export const BASE_LABEL_MAX = 60;
export const isStayKind = (v: unknown): v is StayKind => typeof v === "string" && (STAY_KINDS as readonly string[]).includes(v);

/** Nights saved at once, at most, and how far away they may be. */
export const MAX_NIGHTS = 30;
export const STAY_REACH_DAYS = 400;

/** The night whose place the day `day` starts from. */
export const nightBefore = (day: string) => addDaysKey(day, -1);

/** Every night from `night` to `until`, or null when the dates cannot be right. */
export function nightsOf(night: string, until: string, today: string): string[] | null {
  if (!parseDateKey(night) || !parseDateKey(until) || until < night) return null;
  if (until > addDaysKey(night, MAX_NIGHTS - 1) || night < addDaysKey(today, -STAY_REACH_DAYS) || until > addDaysKey(today, STAY_REACH_DAYS)) return null;
  const out: string[] = [];
  for (let d = night; d <= until; d = addDaysKey(d, 1)) out.push(d);
  return out;
}
