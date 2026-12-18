// Lending the right to approve (SET-03): while the Primary PA is away, a backup PA of the same
// executive may approve schedule changes and money for some whole IST days. Pure rules; the server
// (src/server/change-requests.ts, src/app/(app)/programmes/requests/lend-actions.ts) checks them
// again, together with who the person is now (still a backup PA of that executive, not blocked).

import { USER_MANAGERS, type Role } from "./permissions";
import { addDaysKey, parseDateKey } from "./time";

/** The longest loan, in days (both ends counted). */
export const MAX_LEND_DAYS = 31;
/** How far ahead a loan may start. */
export const LEND_AHEAD_DAYS = 90;

/** Global Admin, Lead PA, or the executive's own Primary PA. A loan is never lent on. */
export function mayLend(who: { role: Role | string; isPrimary: boolean }): boolean {
  return (USER_MANAGERS as readonly string[]).includes(who.role) || (who.role === "pa" && who.isPrimary);
}

/** Ended early by anyone who may lend it, or given back by the person who holds it. */
export function mayEndLending(who: { id: string; role: Role | string; isPrimary: boolean }, loan: { delegateId: string }): boolean {
  return who.id === loan.delegateId || mayLend(who);
}

export type DaysProblem = "past" | "order" | "long" | "far";

/** What is wrong with these days ("YYYY-MM-DD", IST), or null. */
export function daysProblem(from: string, until: string, today: string): DaysProblem | null {
  if (!parseDateKey(from) || !parseDateKey(until) || until < from) return "order";
  if (from < today) return "past";
  if (from > addDaysKey(today, LEND_AHEAD_DAYS)) return "far";
  if (until > addDaysKey(from, MAX_LEND_DAYS - 1)) return "long";
  return null;
}

/** In force on this IST day: within its days and not ended. */
export function inForce(loan: { startsOn: string; endsOn: string; endedAt: Date | null }, day: string): boolean {
  return !loan.endedAt && loan.startsOn <= day && day <= loan.endsOn;
}

/** Two loans of one executive that share a day (only one may hold a day). */
export function overlaps(a: { startsOn: string; endsOn: string }, b: { startsOn: string; endsOn: string }): boolean {
  return a.startsOn <= b.endsOn && b.startsOn <= a.endsOn;
}
