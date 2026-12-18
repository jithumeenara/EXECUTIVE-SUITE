import "server-only";
import { prisma } from "@/lib/db";
import { fullWhere } from "@/server/programme-privacy";
import type { Role } from "@/lib/roles";
import type { Tx } from "@/lib/audit";
import type { Prisma } from "@/generated/prisma/client";
import { AuthorizationError } from "@/lib/authz-error";
import { EXPENSE_CATEGORIES } from "@/lib/labels";
import { blockingClosedMonth, monthKeyOfDate } from "@/lib/month-close";
import { monthName } from "@/i18n/dates";
import { getDictionary, getLocale } from "@/i18n/server";
import { personKey, summarisePeople, totalWithStaff, type PersonLine } from "@/lib/staff-money";
import { isGlobalAdmin, seesGlobalAdmin } from "@/lib/hidden-admin";

/** Only approved expenses count in statements, balances and exports. */
export const COUNTED = { status: "APPROVED" } as const;

const personName = { select: { name: true } } as const;
const accountName = { select: { name: true, role: true } } as const;

/**
 * Who is looking: for anybody but the Global Administrator their name reads "An admin" (src/lib/hidden-admin.ts).
 * Without it (closing a month, which stores figures only) names stay as they are.
 */
export interface MoneyViewer {
  role: string | null;
  anAdmin: string;
  /** The person reading: a private programme's title shows only when they see it whole. */
  id?: string;
}

export function masked<T extends { name: string; role?: string | null } | null>(account: T, viewer?: MoneyViewer): T {
  if (!account || !viewer || seesGlobalAdmin(viewer.role) || !isGlobalAdmin(account.role)) return account;
  return { ...account, name: viewer.anAdmin };
}

/** The money of one executive's office for a month: opening, entries, closing, and what staff hold. */
export async function getMonthStatement(executiveId: string, year: number, month: number, db: Tx = prisma, viewer?: MoneyViewer) {
  // @db.Date columns hold calendar dates at 00:00 UTC.
  const start = new Date(Date.UTC(year, month, 1));
  const end = new Date(Date.UTC(year, month + 1, 1));

  const [advBefore, expBefore, advances, expenses, pending, rejected, closing, staff] = await Promise.all([
    db.advance.aggregate({ where: { executiveId, receivedOn: { lt: start } }, _sum: { amountPaise: true } }),
    db.expense.aggregate({ where: { executiveId, ...COUNTED, spentOn: { lt: start } }, _sum: { amountPaise: true } }),
    db.advance.findMany({ where: { executiveId, receivedOn: { gte: start, lt: end } }, orderBy: [{ receivedOn: "asc" }, { createdAt: "asc" }] }),
    db.expense.findMany({
      where: { executiveId, ...COUNTED, spentOn: { gte: start, lt: end } },
      include: { programme: { select: { id: true, title: true } }, spentByUser: accountName, spentByDriver: personName },
      orderBy: [{ spentOn: "asc" }, { createdAt: "asc" }],
    }),
    db.expense.findMany({
      where: { executiveId, status: "PENDING", spentOn: { gte: start, lt: end } },
      include: { programme: { select: { id: true, title: true } }, spentByUser: accountName, spentByDriver: personName },
      orderBy: [{ spentOn: "asc" }, { createdAt: "asc" }],
    }),
    db.expense.findMany({
      where: { executiveId, status: "REJECTED", spentOn: { gte: start, lt: end } },
      include: { programme: { select: { id: true, title: true } }, spentByUser: accountName, spentByDriver: personName },
      orderBy: [{ spentOn: "asc" }, { createdAt: "asc" }],
    }),
    db.monthClosing.findFirst({ where: { executiveId, month: start, reopenedAt: null }, include: { closedBy: accountName } }),
    staffLines(executiveId, end, db, viewer),
  ]);
  // The money always counts; the programme it was for is named only to those who see it whole.
  const linked = [...new Set([...expenses, ...pending, ...rejected].flatMap((e) => (e.programmeId ? [e.programmeId] : [])))];
  const seen =
    viewer?.id && linked.length > 0
      ? new Set((await db.programme.findMany({ where: { id: { in: linked }, ...fullWhere({ id: viewer.id, role: viewer.role as Role }) }, select: { id: true } })).map((p) => p.id))
      : null;
  const named = <E extends { programmeId: string | null; programme: { id: string; title: string } | null; spentByUser: { name: string; role: string | null } | null }>(e: E): E => ({
    ...e,
    spentByUser: masked(e.spentByUser, viewer),
    ...(seen && e.programmeId && !seen.has(e.programmeId) ? { programmeId: null, programme: null } : {}),
  });

  const opening = (advBefore._sum.amountPaise ?? 0) - (expBefore._sum.amountPaise ?? 0);
  const advanceTotal = advances.reduce((s, a) => s + a.amountPaise, 0);
  const expenseTotal = expenses.reduce((s, e) => s + e.amountPaise, 0);
  const byCategory = EXPENSE_CATEGORIES.map((c) => ({
    category: c,
    total: expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amountPaise, 0),
  })).filter((c) => c.total > 0);

  return {
    opening,
    advances,
    expenses: expenses.map(named),
    pending: pending.map(named),
    rejected: rejected.map(named),
    advanceTotal,
    expenseTotal,
    closing: opening + advanceTotal - expenseTotal,
    byCategory,
    /** What staff hold at the end of the month (positive: they hold it, negative: the office owes it). */
    withStaff: totalWithStaff(staff),
    staff,
    closed: closing && { ...closing, closedBy: masked(closing.closedBy, viewer) },
  };
}

export type MonthStatement = Awaited<ReturnType<typeof getMonthStatement>>;

/** Everyone who has money entries or approved own expenses with this executive, with their balance (up to `before`). */
export async function staffLines(executiveId: string, before?: Date, db: Tx = prisma, viewer?: MoneyViewer): Promise<PersonLine[]> {
  const [money, spent] = await Promise.all([
    db.staffMoney.groupBy({ by: ["userId", "driverId", "kind"], where: { executiveId, ...(before ? { onDate: { lt: before } } : {}) }, _sum: { amountPaise: true } }),
    db.expense.groupBy({
      by: ["spentByUserId", "spentByDriverId"],
      where: { executiveId, ...COUNTED, ...(before ? { spentOn: { lt: before } } : {}), OR: [{ spentByUserId: { not: null } }, { spentByDriverId: { not: null } }] },
      _sum: { amountPaise: true },
    }),
  ]);
  const entries = money.map((m) => ({ userId: m.userId, driverId: m.driverId, kind: m.kind, amountPaise: m._sum.amountPaise ?? 0 }));
  const expenses = spent.map((s) => ({ userId: s.spentByUserId, driverId: s.spentByDriverId, amountPaise: s._sum.amountPaise ?? 0 }));
  const userIds = [...new Set([...entries.map((e) => e.userId), ...expenses.map((e) => e.userId)].filter((x): x is string => x !== null))];
  const driverIds = [...new Set([...entries.map((e) => e.driverId), ...expenses.map((e) => e.driverId)].filter((x): x is string => x !== null))];
  const [users, drivers] = await Promise.all([
    userIds.length ? db.user.findMany({ where: { id: { in: userIds } }, select: { id: true, name: true, role: true } }).then((rows) => rows.map((u) => masked(u, viewer))) : [],
    driverIds.length ? db.driver.findMany({ where: { id: { in: driverIds } }, select: { id: true, name: true } }) : [],
  ]);
  const names = new Map<string, string>([...users.map((u) => [`u:${u.id}`, u.name] as const), ...drivers.map((d) => [`d:${d.id}`, d.name] as const)]);
  return summarisePeople(entries, expenses, names);
}

export interface MoneyPerson {
  /** "u:<account id>" or "d:<staff row id>" (the value of the person fields in the forms). */
  key: string;
  name: string;
  kind: "account" | "staff";
}

/**
 * The people money can be given to, or paid by, for this executive: its PAs and the Admins (accounts)
 * and the active staff rows. Names only. A staff row whose login works as a PA or Admin is listed once, as the account.
 */
export async function moneyPeople(executiveId: string, viewerRole: string | null, db: Tx = prisma): Promise<MoneyPerson[]> {
  const [assigned, admins, staff] = await Promise.all([
    db.executiveAssignment.findMany({ where: { executiveId, user: { role: "pa", deletedAt: null, OR: [{ banned: false }, { banned: null }] } }, select: { user: { select: { id: true, name: true } } } }),
    // The Global Administrator only in their own list (src/lib/hidden-admin.ts).
    db.user.findMany({ where: { role: { in: seesGlobalAdmin(viewerRole) ? ["admin", "superadmin"] : ["admin"] }, deletedAt: null, OR: [{ banned: false }, { banned: null }] }, select: { id: true, name: true } }),
    db.driver.findMany({ where: { active: true, OR: [{ userId: null }, { user: { role: "staff" } }] }, select: { id: true, name: true } }),
  ]);
  const accounts = new Map<string, string>();
  for (const u of [...assigned.map((a) => a.user), ...admins]) accounts.set(u.id, u.name);
  return [
    ...[...accounts].map(([id, name]) => ({ key: `u:${id}`, name, kind: "account" as const })),
    ...staff.map((d) => ({ key: `d:${d.id}`, name: d.name, kind: "staff" as const })),
  ].sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
}

/** "u:<id>" / "d:<id>" → the two columns. Null when it is not one of the executive's people. */
export function whoOf(key: string, people: MoneyPerson[]): { userId: string | null; driverId: string | null } | null {
  if (!people.some((p) => p.key === key)) return null;
  return key.startsWith("u:") ? { userId: key.slice(2), driverId: null } : { userId: null, driverId: key.slice(2) };
}

export { personKey };

/**
 * Called inside the transaction of every write that has a date. Takes one lock per executive (closing and
 * reopening take the same one, so a write and a closing cannot cross), then refuses when the date (old and new
 * date of a change) is in a closed month or in any month before one: a closed month's figures never change.
 * The message names the closed month, in the person's language.
 */
export async function assertMonthsOpen(tx: Prisma.TransactionClient, executiveId: string, dates: (Date | null | undefined)[]) {
  const earliest = dates.filter((d): d is Date => d != null).map(monthKeyOfDate).sort()[0];
  if (!earliest) return;
  await lockMonths(tx, executiveId);
  const closed = await tx.monthClosing.findMany({ where: { executiveId, reopenedAt: null, month: { gte: new Date(`${earliest}-01T00:00:00Z`) } }, select: { month: true } });
  const key = blockingClosedMonth(closed.map((c) => monthKeyOfDate(c.month)), dates);
  if (key) {
    const [t, locale] = await Promise.all([getDictionary().then((d) => d.money), getLocale()]);
    throw new AuthorizationError(t.errors.monthClosed.replace("{month}", monthName(Number(key.slice(0, 4)), Number(key.slice(5)) - 1, locale)));
  }
}

/** One lock for all money writes of an executive (advisory, released at the end of the transaction). */
export async function lockMonths(tx: Prisma.TransactionClient, executiveId: string) {
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`money:${executiveId}`}, 0))`;
}

/** For pages: is the month of this date closed? (The write itself is checked again inside its transaction.) */
export async function isMonthClosed(executiveId: string, date: Date): Promise<boolean> {
  const start = new Date(`${monthKeyOfDate(date)}-01T00:00:00Z`);
  return (await prisma.monthClosing.count({ where: { executiveId, month: { gte: start }, reopenedAt: null } })) > 0;
}
