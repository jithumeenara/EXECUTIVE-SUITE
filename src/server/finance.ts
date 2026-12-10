import "server-only";
import { prisma } from "@/lib/db";
import { EXPENSE_CATEGORIES } from "@/lib/labels";

/** Month statement for one executive: opening balance, entries in the month, closing balance. */
export async function getMonthStatement(executiveId: string, year: number, month: number) {
  // @db.Date columns hold calendar dates at 00:00 UTC.
  const start = new Date(Date.UTC(year, month, 1));
  const end = new Date(Date.UTC(year, month + 1, 1));

  const [advBefore, expBefore, advances, expenses] = await Promise.all([
    prisma.advance.aggregate({ where: { executiveId, receivedOn: { lt: start } }, _sum: { amountPaise: true } }),
    prisma.expense.aggregate({ where: { executiveId, spentOn: { lt: start } }, _sum: { amountPaise: true } }),
    prisma.advance.findMany({ where: { executiveId, receivedOn: { gte: start, lt: end } }, orderBy: { receivedOn: "asc" } }),
    prisma.expense.findMany({
      where: { executiveId, spentOn: { gte: start, lt: end } },
      include: { programme: { select: { id: true, title: true } } },
      orderBy: { spentOn: "asc" },
    }),
  ]);

  const opening = (advBefore._sum.amountPaise ?? 0) - (expBefore._sum.amountPaise ?? 0);
  const advanceTotal = advances.reduce((s, a) => s + a.amountPaise, 0);
  const expenseTotal = expenses.reduce((s, e) => s + e.amountPaise, 0);
  const byCategory = EXPENSE_CATEGORIES.map((c) => ({
    category: c,
    total: expenses.filter((e) => e.category === c).reduce((s, e) => s + e.amountPaise, 0),
  }));

  return { opening, advances, expenses, advanceTotal, expenseTotal, closing: opening + advanceTotal - expenseTotal, byCategory };
}
