import "server-only";
import { prisma } from "@/lib/db";
import type { Prisma } from "@/generated/prisma/client";
import { parseDateKey, todayKey } from "@/lib/time";

// Who drives an executive on a day (day_drivers): the choice for that one day, else the usual driver,
// who comes by himself every day. The caller has checked that the person may see these executives.

export interface DayDriver {
  executiveId: string;
  /** Null: the office said that nobody drives on this day. */
  driver: { id: string; name: string } | null;
  /** The usual driver, not one chosen for this day only. */
  usual: boolean;
  /** A usual driver is set, also when another one was chosen for this day. */
  hasUsual: boolean;
  /** From today on: does not work here or does not drive any more, so somebody else is needed. */
  gone: boolean;
}

const ROW = { executiveId: true, driver: { select: { id: true, name: true, active: true, isDriver: true } } } as const;

/** The drivers of one IST day, for executives that have one (or where the office said nobody). */
export async function driversOfDay(date: string, executiveIds?: string[], db: Prisma.TransactionClient = prisma): Promise<Map<string, DayDriver>> {
  const day = parseDateKey(date)!;
  const where = executiveIds ? { executiveId: { in: executiveIds } } : {};
  const [usual, chosen] = await Promise.all([
    db.dayDriver.findMany({ where: { ...where, everyDay: true, date: { lte: day } }, orderBy: [{ executiveId: "asc" }, { date: "desc" }], distinct: ["executiveId"], select: ROW }),
    db.dayDriver.findMany({ where: { ...where, everyDay: false, date: day }, select: ROW }),
  ]);
  const past = date < todayKey();
  const out = new Map<string, DayDriver>();
  for (const [rows, isUsual] of [[usual, true], [chosen, false]] as const) {
    for (const { executiveId, driver } of rows) {
      out.set(executiveId, { executiveId, usual: isUsual, hasUsual: isUsual || out.has(executiveId), driver: driver && { id: driver.id, name: driver.name }, gone: !past && driver !== null && !(driver.active && driver.isDriver) });
    }
  }
  return out;
}

/** Who drives this executive on that day, if somebody who still does. */
export async function driverOfDay(executiveId: string, date: string): Promise<{ id: string; name: string } | null> {
  const d = (await driversOfDay(date, [executiveId])).get(executiveId);
  return d && !d.gone ? d.driver : null;
}
