import { formatLongDay, formatTime, istDateKey, istDayRange } from "@/lib/time";
import type { ProgrammeStatusValue } from "@/lib/labels";

// What happened on the day (en route, started, completed, running over) can be recorded only once
// the programme's day has come (IST). On the day itself it may be early: a meeting set for 11:00
// that took place at 07:00 is recorded at 07:00. A programme on a later day can be confirmed,
// moved, postponed, cancelled or deleted, but never marked as under way or done.
// En route also opens EN_ROUTE_LEAD_HOURS before the start, so the car can leave at 23:40 for a
// programme just after midnight. (Long travel the evening before is recorded on the journey legs.)

/** Statuses that say something happened, not what is planned. */
export const DAY_OF_STATUSES: readonly ProgrammeStatusValue[] = ["EN_ROUTE", "ONGOING", "COMPLETED"];

/** How long before the start "En route" may be recorded, when that is before the day starts. */
export const EN_ROUTE_LEAD_HOURS = 6;

/** The moment the programme's day starts (00:00 IST that day). */
export function dayOpensAt(officialStart: Date): Date {
  return istDayRange(istDateKey(officialStart)).start;
}

/** From when this status may be recorded for the programme; null when it may be set any time. */
export function recordableFrom(to: ProgrammeStatusValue | "RUNNING_OVER", officialStart: Date): Date | null {
  if (to !== "RUNNING_OVER" && !DAY_OF_STATUSES.includes(to)) return null;
  const day = dayOpensAt(officialStart);
  if (to !== "EN_ROUTE") return day;
  const lead = new Date(officialStart.getTime() - EN_ROUTE_LEAD_HOURS * 3_600_000);
  return lead < day ? lead : day;
}

/** True when the programme's day has not come yet, so nothing can be recorded as happening. */
export function beforeItsDay(officialStart: Date, now = new Date()): boolean {
  return now < dayOpensAt(officialStart);
}

/** True when this status cannot be recorded yet. */
export function tooEarly(to: ProgrammeStatusValue | "RUNNING_OVER", officialStart: Date, now = new Date()): boolean {
  const from = recordableFrom(to, officialStart);
  return from !== null && now < from;
}

/** The refusal shown when someone tries too early; null when it is allowed. */
export function tooEarlyMessage(to: ProgrammeStatusValue | "RUNNING_OVER", officialStart: Date, now = new Date()): string | null {
  if (!tooEarly(to, officialStart, now)) return null;
  const what = to === "EN_ROUTE" ? "en route" : to === "ONGOING" ? "started" : to === "COMPLETED" ? "completed" : "running over";
  const from = recordableFrom(to, officialStart)!;
  const when = to === "EN_ROUTE" && from < dayOpensAt(officialStart) ? `from ${formatTime(from)} the evening before` : "only on that day";
  return `This programme is on ${formatLongDay(officialStart)}. It can be marked ${what} ${when}. Until then it can be confirmed, moved, postponed or cancelled.`;
}

/** Journeys: "Departed", "Arrived", under way and completed may be recorded from this long before the planned departure. */
export const JOURNEY_RECORD_LEAD_HOURS = 12;

/** True when a journey cannot be marked under way or completed yet. */
export function journeyTooEarly(status: string, plannedDeparture: Date, now = new Date()): boolean {
  if (status !== "IN_PROGRESS" && status !== "COMPLETED") return false;
  return now.getTime() < plannedDeparture.getTime() - JOURNEY_RECORD_LEAD_HOURS * 3_600_000;
}
