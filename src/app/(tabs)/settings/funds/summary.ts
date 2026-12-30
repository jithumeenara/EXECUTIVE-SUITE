import "server-only";
import { prisma } from "@/lib/db";
import { periodLabel, periodStart, spanOf } from "@/lib/fund-sums";

// What the settings pages say about each fund: the amount of the period now and what was spent before the app.

interface EarlierRow {
  mode: string;
  totalAll: bigint;
  unknownAll: bigint;
}

/** All money spent before the app for one fund, in paise (what the chosen way counts). */
export function earlierTotal(e: EarlierRow | null, cats: { earlier: { all: bigint } | null }[]): number {
  if (!e || e.mode === "none") return 0;
  if (e.mode === "total") return Number(e.totalAll);
  return cats.reduce((a, c) => a + Number(c.earlier?.all ?? 0), 0) + Number(e.unknownAll);
}

export async function fundList(fy: number) {
  const funds = await prisma.fund.findMany({
    where: { removedAt: null },
    orderBy: [{ active: "desc" }, { position: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      active: true,
      span: true,
      spanFrom: true,
      termLimit: true,
      years: { select: { fy: true, amount: true } },
      earlier: { select: { mode: true, totalAll: true, unknownAll: true } },
      categories: { select: { earlier: { select: { all: true } } } },
    },
  });
  return funds.map((f) => {
    const span = spanOf(f.span, f.spanFrom);
    const now = f.years.find((y) => y.fy === periodStart(span, fy));
    const amount = span.years === 0 ? f.termLimit : (now?.amount ?? null);
    return { id: f.id, name: f.name, active: f.active, /** "" = the whole term */ period: periodLabel(span, fy), amount: amount === null ? null : Number(amount), earlier: earlierTotal(f.earlier, f.categories) };
  });
}
