import "server-only";
import { prisma } from "@/lib/db";
import { MOVE_OFFICERS, officersOf } from "@/lib/officers";
import {
  areaShare,
  categoryFigures,
  fyOf,
  periodLabel,
  samePeriod,
  spanOf,
  termFigures,
  termLimitOf,
  yearFigures,
  type Category,
  type Earlier,
  type Fund,
  type Term,
  type Work,
} from "@/lib/fund-sums";
import { holdOf, isClosed, isStageMark, type Hold, type Move, type Span } from "@/lib/work-rules";

// Reads for the fund pages and the profile. Every figure comes from src/lib/fund-sums.ts and
// src/lib/work-rules.ts, so the fund page, the category page, the work page and the profile can
// never show different sums. Every office login may read these.

const day = (d: Date) => d.toISOString().slice(0, 10);
const n = (v: bigint | number | null | undefined) => (v === null || v === undefined ? 0 : Number(v));

export interface WorkRow extends Work {
  name: string;
  place: string | null;
  area: "sc" | "st" | null;
  hold: Hold | null;
  /** The stage now, or null before the first move. */
  stage: string | null;
}

export async function electionPeriods(): Promise<Span[]> {
  const rows = await prisma.electionPeriod.findMany({ orderBy: { fromDay: "asc" }, select: { fromDay: true, toDay: true } });
  return rows.map((r) => ({ from: day(r.fromDay), to: day(r.toDay) }));
}

/** The funds in use, in their order. */
export const activeFunds = () => prisma.fund.findMany({ where: { active: true }, orderBy: [{ position: "asc" }, { name: "asc" }], select: { id: true, name: true } });

function toFund(f: { span: number; spanFrom: number | null; termLimit: bigint | null; carryForward: boolean; overTakesNext: boolean; openingFy: number | null; openingAmount: bigint | null; years: { fy: number; amount: bigint }[] }): Fund {
  return {
    span: spanOf(f.span, f.spanFrom),
    yearly: Object.fromEntries(f.years.map((y) => [y.fy, n(y.amount)])),
    termLimit: f.termLimit === null ? null : n(f.termLimit),
    carryForward: f.carryForward,
    overTakesNext: f.overTakesNext,
    opening: f.openingFy !== null && f.openingAmount !== null ? { fy: f.openingFy, amount: n(f.openingAmount) } : null,
  };
}

function toEarlier(
  e: { mode: string; fy: number | null; totalAll: bigint; totalThisYear: bigint; unknownAll: bigint; unknownThisYear: bigint } | null,
  cats: { id: string; earlier: { all: bigint; thisYear: bigint; withinDates: bigint | null } | null }[],
): Earlier {
  if (!e || e.fy === null || e.mode === "none") return { mode: "none" };
  if (e.mode === "total") return { mode: "total", all: n(e.totalAll), thisYear: n(e.totalThisYear), fy: e.fy };
  return {
    mode: "byCategory",
    fy: e.fy,
    byCategory: Object.fromEntries(cats.filter((c) => c.earlier).map((c) => [c.id, { all: n(c.earlier!.all), thisYear: n(c.earlier!.thisYear), withinDates: c.earlier!.withinDates === null ? undefined : n(c.earlier!.withinDates) }])),
    unknown: { all: n(e.unknownAll), thisYear: n(e.unknownThisYear) },
  };
}

const toCategory = (c: { id: string; amount: bigint | null; period: string; periodFrom: Date | null; periodTo: Date | null }): Category => ({
  id: c.id,
  amount: c.amount === null ? null : n(c.amount),
  period: c.period === "dates" && c.periodFrom && c.periodTo ? { kind: "dates", from: day(c.periodFrom), to: day(c.periodTo) } : c.period === "term" ? { kind: "term" } : { kind: "year" },
});

const workSelect = {
  id: true,
  categoryId: true,
  name: true,
  place: true,
  fy: true,
  since: true,
  sanctioned: true,
  spent: true,
  area: true,
  moves: {
    select: {
      id: true,
      onDay: true,
      createdAt: true,
      stage: { select: { id: true, name: true, alertDays: true, mark: true } },
      ...MOVE_OFFICERS,
      extensions: { select: { days: true } },
    },
  },
} as const;

type WorkRead = { id: string; categoryId: string; name: string; place: string | null; fy: number; since: Date; sanctioned: bigint; spent: bigint; area: string | null; moves: { id: string; onDay: Date; createdAt: Date; stage: { id: string; name: string; alertDays: number; mark: string | null }; officer: { id: string; name: string } | null; officers: { officer: { id: string; name: string } }[]; extensions: { days: number }[] }[] };

/** All the officers of a move as one name, so lists and messages show everybody. */
const joined = (m: WorkRead["moves"][number]) => {
  const all = officersOf(m);
  return all.length ? { id: all[0].id, name: all.map((o) => o.name).join(", ") } : null;
};

export function toMoves(moves: WorkRead["moves"]): Move[] {
  return moves.map((m) => ({
    id: m.id,
    onDay: day(m.onDay),
    createdAt: m.createdAt.getTime(),
    stage: { id: m.stage.id, name: m.stage.name, alertDays: m.stage.alertDays, mark: isStageMark(m.stage.mark) ? m.stage.mark : null },
    officer: joined(m),
    added: m.extensions.reduce((a, x) => a + x.days, 0),
  }));
}

function toWork(w: WorkRead, today: string, election: Span[]): WorkRow {
  const moves = toMoves(w.moves);
  const hold = holdOf(moves, today, election);
  return {
    id: w.id,
    categoryId: w.categoryId,
    name: w.name,
    place: w.place,
    fy: w.fy,
    since: day(w.since),
    sanctioned: n(w.sanctioned),
    spent: n(w.spent),
    closed: isClosed(hold?.move ?? null),
    area: w.area === "sc" || w.area === "st" ? w.area : null,
    hold,
    stage: hold?.move.stage.name ?? null,
  };
}

/** Everything one fund's pages need, for the period financial year `fy` (default: today's) lies in. */
export async function fundOverview(fundId: string, term: Term, today: string, fy = fyOf(today)) {
  const [f, election] = await Promise.all([
    prisma.fund.findFirst({
      where: { id: fundId, active: true },
      select: {
        id: true,
        name: true,
        note: true,
        span: true,
        spanFrom: true,
        termLimit: true,
        carryForward: true,
        overTakesNext: true,
        openingFy: true,
        openingAmount: true,
        years: { select: { fy: true, amount: true } },
        earlier: true,
        categories: {
          orderBy: [{ position: "asc" }, { name: "asc" }],
          select: { id: true, name: true, amount: true, period: true, periodFrom: true, periodTo: true, earlier: true, works: { where: { removedAt: null }, select: workSelect } },
        },
      },
    }),
    electionPeriods(),
  ]);
  if (!f) return null;
  const fund = toFund(f);
  const span = fund.span!;
  const earlier = toEarlier(f.earlier, f.categories);
  const works = f.categories.flatMap((c) => c.works.map((w) => toWork(w, today, election)));
  const year = yearFigures(fund, works, earlier, fy);
  const whole = termFigures(fund, works, earlier, term);
  const categories = f.categories.map((c) => {
    const cat = toCategory(c);
    const figures = categoryFigures(cat, works, earlier, term, fy, span);
    return { id: c.id, name: c.name, period: cat.period, amount: cat.amount, figures, count: works.filter((w) => w.categoryId === c.id).length };
  });
  return {
    id: f.id,
    name: f.name,
    note: f.note,
    fy,
    span: { ...span, label: periodLabel(span, fy) },
    year,
    term: whole,
    termLimit: termLimitOf(fund, term),
    earlier,
    categories,
    works,
    stuck: works.filter((w) => w.hold?.state === "ask").sort((a, b) => (b.hold?.days ?? 0) - (a.hold?.days ?? 0)),
    area: areaShare(works, fy, year.limit, span),
    election,
  };
}

export interface FundTotals {
  /** Null when no fund in the sum has a limit for the period. */
  limit: number | null;
  used: number;
  spent: number;
  needed: number;
  balance: number | null;
  finished: number;
  running: number;
}

/**
 * The total of all funds in use, for the profile (REBUILD.md 6.0: "the profile shows the total of
 * all"). Each fund is worked out alone by the same functions as the fund page, then added up; this
 * total is shown only, never used to check a limit.
 */
export async function allFundsTotals(term: Term, today: string, fy = fyOf(today)): Promise<{ year: FundTotals; term: FundTotals; funds: number; allYearly: boolean; stuck: WorkRow[] }> {
  const funds = await activeFunds();
  const views = (await Promise.all(funds.map((f) => fundOverview(f.id, term, today, fy)))).filter((v) => v !== null);
  const add = (pick: (v: (typeof views)[number]) => { limit: number | null; used: number; spent: number; needed: number; balance: number | null }, inYear: boolean): FundTotals => {
    const parts = views.map(pick);
    const limited = parts.filter((p) => p.limit !== null);
    const works = views.flatMap((v) => (inYear ? v.works.filter((w) => samePeriod(v.span, w.fy, fy)) : v.works));
    return {
      limit: limited.length ? limited.reduce((a, p) => a + (p.limit ?? 0), 0) : null,
      used: parts.reduce((a, p) => a + p.used, 0),
      spent: parts.reduce((a, p) => a + p.spent, 0),
      needed: parts.reduce((a, p) => a + p.needed, 0),
      balance: limited.length ? limited.reduce((a, p) => a + (p.balance ?? 0), 0) : null,
      finished: works.filter((w) => w.hold?.state === "done").length,
      running: works.filter((w) => w.hold?.state !== "done").length,
    };
  };
  return { year: add((v) => v.year, true), term: add((v) => v.term, false), funds: views.length, allYearly: views.every((v) => v.span.years === 1), stuck: views.flatMap((v) => v.stuck).sort((a, b) => (b.hold?.days ?? 0) - (a.hold?.days ?? 0)) };
}
