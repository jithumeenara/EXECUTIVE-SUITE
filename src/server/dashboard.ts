import "server-only";
import { prisma } from "@/lib/db";
import type { Term } from "@/lib/fund-sums";
import { addDaysKey, istDayRange } from "@/lib/time";
import { allFundsTotals } from "@/server/funds";
import { arrivals } from "@/server/reports";
import { cardsBetween } from "@/server/programmes";

// The figures of the dashboard (owner, 25 Dec 2026). The fund's sums are the ones of the profile and
// the fund page (allFundsTotals), never worked out again here. Every office login may see them.

const COUNTED = { OR: [{ invitation: null }, { invitation: "accepted" }] };

/** Programmes of the term marked attended, promises still open, works, the fund, and the next seven days. */
export async function dashboardFigures(term: Term, today: string, now: Date) {
  const { start } = istDayRange(today);
  const days = Array.from({ length: 7 }, (_, i) => addDaysKey(today, i));
  const [attended, promises, funds, cards, there] = await Promise.all([
    prisma.programme.count({ where: { ...COUNTED, status: "attended", startsAt: { gte: istDayRange(term.from).start, lt: istDayRange(term.to).end } } }),
    prisma.todo.count({ where: { doneAt: null } }),
    allFundsTotals(term, today),
    cardsBetween(start, istDayRange(days[6]).end, now),
    arrivals(term, now),
  ]);
  const week = days.map((day) => ({ day, n: cards.filter((c) => c.date === day && c.status !== "no" && c.status !== "put").length }));
  return { onTime: { onTime: there.onTime, late: there.late, unmarked: there.unmarked }, attended, promises, funds, week };
}
export type DashboardFigures = Awaited<ReturnType<typeof dashboardFigures>>;
