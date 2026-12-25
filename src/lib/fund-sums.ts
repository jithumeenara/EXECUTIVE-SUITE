// The sums of a fund (REBUILD.md 6.4, DECISIONS.md 1, 3, 4). Pure: no database, no clock. Money is
// whole paise; days are IST day keys "YYYY-MM-DD"; a financial year is named by the year it starts
// (2026 = 1 April 2026 to 31 March 2027).
//
//   committed(work) = bill passed ? spent : sanctioned
//   used(period)    = committed of the period's works + earlier spending of the period
//   spent(period)   = spent of the period's works + earlier spending of the period
//   still needed    = used - spent
//   balance         = limit - used
//
// Spent money is part of the committed amount and is never taken off twice. Going over a limit is
// shown, never refused. The page and the profile both use these functions, so they cannot differ.

export type Paise = number;

/** The financial year a day belongs to (April to March), named by the year it starts. */
export function fyOf(day: string): number {
  const [y, m] = day.split("-").map(Number);
  return m >= 4 ? y : y - 1;
}

export const fyStart = (fy: number) => `${fy}-04-01`;
export const fyEnd = (fy: number) => `${fy + 1}-03-31`;
/** "2026-27" */
export const fyLabel = (fy: number) => `${fy}-${String((fy + 1) % 100).padStart(2, "0")}`;

/** Every financial year a term touches, in order (a term from June to May touches six, not five). */
export function termYears(from: string, to: string): number[] {
  const out: number[] = [];
  for (let y = fyOf(from); y <= fyOf(to); y++) out.push(y);
  return out;
}

export interface Term {
  from: string;
  to: string;
}

export interface Work {
  id: string;
  categoryId: string;
  /** The financial year chosen when it was added. */
  fy: number;
  /** The day it counts from for a category with its own dates (recommended or added). */
  since: string;
  sanctioned: Paise;
  spent: Paise;
  /** At the stage marked "bill passed / closed": only then does the spent amount replace the sanctioned one. */
  closed: boolean;
}

export type CategoryPeriod = { kind: "year" } | { kind: "term" } | { kind: "dates"; from: string; to: string };

export interface Category {
  id: string;
  /** Null: its works draw on the overall fund. */
  amount: Paise | null;
  period: CategoryPeriod;
}

/** Money spent before the app was used (REBUILD.md 6.3). */
export type Earlier =
  | { mode: "none" }
  | {
      mode: "total";
      all: Paise;
      /** The part of `all` in financial year `fy` (stored, so a new year stops counting it). */
      thisYear: Paise;
      fy: number;
    }
  | {
      mode: "byCategory";
      fy: number;
      byCategory: Record<string, { all: Paise; thisYear: Paise; withinDates?: Paise }>;
      /** What could not be split: counted in the fund's figures only. */
      unknown: { all: Paise; thisYear: Paise };
    };

export interface Fund {
  /** The limit of each financial year; a year with none has no limit given. */
  yearly: Record<number, Paise>;
  /** Null: worked out from the yearly limits. */
  termLimit: Paise | null;
  /** An unused yearly balance moves to the next year. */
  carryForward: boolean;
  /** An amount over a year's limit is taken from the next year's balance (DECISIONS.md 3). */
  overTakesNext: boolean;
  /** The balance brought from years before `openingFy`, typed once by the office. */
  opening: { fy: number; amount: Paise } | null;
}

export const committed = (w: Work): Paise => (w.closed ? w.spent : w.sanctioned);

const sum = <T>(xs: readonly T[], f: (x: T) => number) => xs.reduce((a, x) => a + f(x), 0);

export interface Figures {
  /** Null when no limit is given for this period. */
  limit: Paise | null;
  used: Paise;
  spent: Paise;
  /** used - spent */
  needed: Paise;
  /** limit - used; negative means over the limit (shown as "over by", never as a minus figure). */
  balance: Paise | null;
  /** Earlier spending inside these figures. */
  earlier: { used: Paise };
}

function figures(limit: Paise | null, works: readonly Work[], earlier: Paise): Figures {
  const used = sum(works, committed) + earlier;
  const spent = sum(works, (w) => w.spent) + earlier;
  return { limit, used, spent, needed: used - spent, balance: limit === null ? null : limit - used, earlier: { used: earlier } };
}

/** Earlier spending of the whole fund that counts in financial year `fy`. */
export function earlierInYear(e: Earlier, fy: number): Paise {
  if (e.mode === "none" || e.fy !== fy) return 0;
  if (e.mode === "total") return e.thisYear;
  return sum(Object.values(e.byCategory), (c) => c.thisYear) + e.unknown.thisYear;
}

/** All earlier spending of the whole fund (the term). */
export function earlierAll(e: Earlier): Paise {
  if (e.mode === "none") return 0;
  if (e.mode === "total") return e.all;
  return sum(Object.values(e.byCategory), (c) => c.all) + e.unknown.all;
}

/** The term limit, and whether it was worked out from the yearly limits (said on the form). */
export function termLimitOf(fund: Fund, term: Term): { amount: Paise | null; workedOut: boolean; missingYears: number[] } {
  if (fund.termLimit !== null) return { amount: fund.termLimit, workedOut: false, missingYears: [] };
  const years = termYears(term.from, term.to);
  const missingYears = years.filter((y) => fund.yearly[y] === undefined);
  if (missingYears.length === years.length) return { amount: null, workedOut: true, missingYears };
  return { amount: sum(years, (y) => fund.yearly[y] ?? 0), workedOut: true, missingYears };
}

export interface YearFigures extends Figures {
  fy: number;
  /** The year's own limit, before the carry. */
  ownLimit: Paise | null;
  /** Brought from the year before (negative: taken because that year went over). */
  carriedIn: Paise;
  /** Works sanctioned in an earlier year and not closed: sanctioned - spent (DECISIONS.md 4). Not in the balance. */
  stillToPayEarlier: Paise;
}

/**
 * The figures of one financial year, with the carry from the years before worked out again from
 * the start every time (a work finished under budget in an old year changes the later years).
 */
export function yearFigures(fund: Fund, works: readonly Work[], earlier: Earlier, fy: number): YearFigures {
  let carry = 0;
  const first = fund.opening?.fy;
  if (first !== undefined && fy >= first) {
    carry = fund.opening!.amount;
    for (let y = first; y < fy; y++) {
      const own = fund.yearly[y] ?? 0;
      const left = own + carry - (sum(works.filter((w) => w.fy === y), committed) + earlierInYear(earlier, y));
      carry = left >= 0 ? (fund.carryForward ? left : 0) : fund.overTakesNext ? left : 0;
    }
  }
  const own = fund.yearly[fy];
  const limit = own === undefined && carry === 0 ? null : (own ?? 0) + carry;
  const base = figures(limit, works.filter((w) => w.fy === fy), earlierInYear(earlier, fy));
  const stillToPayEarlier = sum(
    works.filter((w) => w.fy < fy && !w.closed),
    (w) => Math.max(0, w.sanctioned - w.spent),
  );
  return { ...base, fy, ownLimit: own ?? null, carriedIn: carry, stillToPayEarlier };
}

/** The figures of the whole term. */
export function termFigures(fund: Fund, works: readonly Work[], earlier: Earlier, term: Term): Figures & { workedOut: boolean } {
  const lim = termLimitOf(fund, term);
  return { ...figures(lim.amount, works, earlierAll(earlier)), workedOut: lim.workedOut };
}

/** The days a category's amount covers, for financial year `fy` when it counts by year. */
export function categoryDays(c: Category, term: Term, fy: number): { from: string; to: string } {
  if (c.period.kind === "term") return { from: term.from, to: term.to };
  if (c.period.kind === "dates") return { from: c.period.from, to: c.period.to };
  return { from: fyStart(fy), to: fyEnd(fy) };
}

/**
 * The figures of one category. Earlier spending given only as one total is not split over the
 * categories (`earlierUnsplit`): it is never guessed, and shows in the fund's figures only.
 */
export function categoryFigures(
  c: Category,
  works: readonly Work[],
  earlier: Earlier,
  term: Term,
  fy: number,
): Figures & { works: Work[]; earlierUnsplit: boolean } {
  const own = works.filter((w) => w.categoryId === c.id);
  const inPeriod =
    c.period.kind === "year"
      ? own.filter((w) => w.fy === fy)
      : c.period.kind === "dates"
        ? own.filter((w) => w.since >= (c.period as { from: string }).from && w.since <= (c.period as { to: string }).to)
        : own;
  let early = 0;
  if (earlier.mode === "byCategory") {
    const e = earlier.byCategory[c.id];
    if (e) early = c.period.kind === "year" ? (earlier.fy === fy ? e.thisYear : 0) : c.period.kind === "term" ? e.all : (e.withinDates ?? 0);
  }
  return { ...figures(c.amount, inPeriod, early), works: inPeriod, earlierUnsplit: earlier.mode === "total" && earlier.all > 0 };
}

/** A part can never be more than its total (REBUILD.md 6.3): the first problem, or null. */
export function earlierProblem(e: Earlier): "partOverTotal" | "negative" | null {
  if (e.mode === "none") return null;
  const pairs: [number, number, number?][] =
    e.mode === "total" ? [[e.all, e.thisYear]] : [...Object.values(e.byCategory).map((c) => [c.all, c.thisYear, c.withinDates] as [number, number, number?]), [e.unknown.all, e.unknown.thisYear]];
  for (const [all, part, within] of pairs) {
    if (all < 0 || part < 0 || (within ?? 0) < 0) return "negative";
    if (part > all || (within ?? 0) > all) return "partOverTotal";
  }
  return null;
}

/** Share of a year's limit committed to works marked for Scheduled Caste / Scheduled Tribe areas. */
export function areaShare(works: readonly (Work & { area: "sc" | "st" | null })[], fy: number, limit: Paise | null) {
  const of = (a: "sc" | "st") => sum(works.filter((w) => w.fy === fy && w.area === a), committed);
  const pct = (n: number) => (limit && limit > 0 ? Math.round((n / limit) * 1000) / 10 : null);
  return { sc: { amount: of("sc"), percent: pct(of("sc")), aim: 15 }, st: { amount: of("st"), percent: pct(of("st")), aim: 7.5 } };
}

/** Rupees typed by a person ("1,00,000", "100000", "₹ 1,00,000.50") to paise; null when not a sum. */
export function parseRupees(text: string): Paise | null {
  const t = text.replace(/[₹,\s]/g, "");
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(t)) return null;
  const [whole, frac = ""] = t.split(".");
  return Number(whole) * 100 + Number(frac.padEnd(2, "0"));
}

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
/** "₹1,00,000" (Indian grouping, whole rupees; a negative is shown by the caller as "over by"). */
export const rupees = (p: Paise) => `₹${inr.format(Math.round(Math.abs(p) / 100))}`;
