import { formatLongDay, istDateKey, istDayRange } from "@/lib/time";
import type { ProgrammeStatusValue } from "@/lib/labels";

// What happened on the day (en route, started, completed, running over) can be recorded only once
// the programme's day has come (IST). On the day itself it may be early: a meeting set for 11:00
// that took place at 07:00 is recorded at 07:00. A programme on a later day can be confirmed,
// moved, postponed, cancelled or deleted, but never marked as under way or done.
// (Long travel the evening before is recorded on the journey legs: Departed / Arrived.)

/** Statuses that say something happened, not what is planned. */
export const DAY_OF_STATUSES: readonly ProgrammeStatusValue[] = ["EN_ROUTE", "ONGOING", "COMPLETED"];

/** The moment the programme's day starts (00:00 IST that day). */
export function dayOpensAt(officialStart: Date): Date {
  return istDayRange(istDateKey(officialStart)).start;
}

/** True when the programme's day has not come yet, so nothing can be recorded as happening. */
export function beforeItsDay(officialStart: Date, now = new Date()): boolean {
  return now < dayOpensAt(officialStart);
}

/** The refusal shown when someone tries too early; null when it is allowed. */
export function tooEarlyMessage(to: ProgrammeStatusValue | "RUNNING_OVER", officialStart: Date, now = new Date()): string | null {
  if (to !== "RUNNING_OVER" && !DAY_OF_STATUSES.includes(to)) return null;
  if (!beforeItsDay(officialStart, now)) return null;
  const what = to === "EN_ROUTE" ? "en route" : to === "ONGOING" ? "started" : to === "COMPLETED" ? "completed" : "running over";
  return `This programme is on ${formatLongDay(officialStart)}. It can be marked ${what} only on that day. Until then you can confirm, move, postpone or cancel it.`;
}
