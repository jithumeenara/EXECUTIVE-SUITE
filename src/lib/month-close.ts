// Month closing rules (pure, unit-tested). A closed month accepts no new, changed or deleted entry.
import { parseDateKey } from "@/lib/time";

/** "2026-12" for a calendar date held as 00:00 UTC (the way @db.Date columns come back). */
export function monthKeyOfDate(d: Date): string {
  return d.toISOString().slice(0, 7);
}

/** First day of "2026-12" as a calendar date, or null for anything that is not a month. */
export function monthStartOf(key: string): Date | null {
  return /^\d{4}-\d{2}$/.test(key) ? parseDateKey(`${key}-01`) : null;
}

export function previousMonthKey(key: string): string {
  const [y, m] = key.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 2, 1));
  return d.toISOString().slice(0, 7);
}

export function closedMonthKeys(months: Date[]): Set<string> {
  return new Set(months.map(monthKeyOfDate));
}

/** True when any of the dates (the old and the new date of a change) falls in a closed month. */
export function touchesClosedMonth(closed: Set<string>, dates: (Date | null | undefined)[]): boolean {
  return dates.some((d) => d != null && closed.has(monthKeyOfDate(d)));
}

/** An approver closes (Global Admin, Admin, or the executive's Primary PA). */
export function canCloseMonth(who: { role: string; isApprover: boolean }): boolean {
  return who.isApprover && who.role !== "executive" && who.role !== "staff";
}

/** Opening a closed month again is for the Global Admin and the Admin only. */
export function canReopenMonth(role: string): boolean {
  return role === "superadmin" || role === "admin";
}

export function closeFigures(s: { opening: number; advanceTotal: number; expenseTotal: number }) {
  return { openingPaise: s.opening, advancePaise: s.advanceTotal, expensePaise: s.expenseTotal, closingPaise: s.opening + s.advanceTotal - s.expenseTotal };
}

/**
 * A closed month's figures never change, and neither do those of any month before it (they feed its
 * brought-forward figure). Returns the nearest closed month at or after the earliest of the dates, or null.
 */
export function blockingClosedMonth(closedKeys: Iterable<string>, dates: (Date | null | undefined)[]): string | null {
  const months = dates.filter((x): x is Date => x != null).map(monthKeyOfDate).sort();
  if (months.length === 0) return null;
  const earliest = months[0];
  return [...closedKeys].filter((k) => k >= earliest).sort()[0] ?? null;
}
