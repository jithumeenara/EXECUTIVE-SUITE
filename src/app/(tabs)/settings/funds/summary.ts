import "server-only";
import { prisma } from "@/lib/db";

// What the settings pages say about each fund: this year's amount and what was spent before the app.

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
    orderBy: [{ active: "desc" }, { position: "asc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      active: true,
      years: { where: { fy }, select: { amount: true } },
      earlier: { select: { mode: true, totalAll: true, unknownAll: true } },
      categories: { select: { earlier: { select: { all: true } } } },
    },
  });
  return funds.map((f) => ({ id: f.id, name: f.name, active: f.active, year: f.years[0] ? Number(f.years[0].amount) : null, earlier: earlierTotal(f.earlier, f.categories) }));
}
