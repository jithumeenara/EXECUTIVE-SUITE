import { describe, expect, it } from "vitest";
import {
  areaShare,
  categoryFigures,
  committed,
  earlierProblem,
  fyLabel,
  fyOf,
  parseRupees,
  periodEnd,
  periodLabel,
  periodStarts,
  rupees,
  termFigures,
  termLimitOf,
  termYears,
  yearFigures,
  type Category,
  type Earlier,
  type Fund,
  type Work,
} from "@/lib/fund-sums";

// REBUILD.md 6.4: "Test with: a term begun two years ago with only a total; the same by category; a
// category with its own dates; a work finished under budget; a work over budget; the change of
// financial year; Rajya Sabha six years." Amounts are invented. ₹1 = 100 paise.

const L = 100_000_00; // ₹1,00,000
const term = { from: "2024-06-01", to: "2029-05-31" }; // begun two years before FY 2026-27
const fund = (over: Partial<Fund> = {}): Fund => ({
  yearly: { 2024: 40 * L, 2025: 40 * L, 2026: 40 * L, 2027: 40 * L, 2028: 40 * L, 2029: 40 * L },
  termLimit: null,
  carryForward: false,
  overTakesNext: false,
  opening: null,
  ...over,
});
let n = 0;
const work = (over: Partial<Work> = {}): Work => ({ id: `w${n++}`, categoryId: "sports", fy: 2026, since: "2026-06-01", sanctioned: L, spent: 0, closed: false, ...over });
const sports: Category = { id: "sports", amount: 10 * L, period: { kind: "year" } };

describe("financial years", () => {
  it("April starts a year; March ends it", () => {
    expect(fyOf("2026-03-31")).toBe(2025);
    expect(fyOf("2026-04-01")).toBe(2026);
    expect(fyLabel(2026)).toBe("2026-27");
    expect(fyLabel(2099)).toBe("2099-00");
  });
  it("a term from June to May touches six years", () => {
    expect(termYears("2024-06-01", "2029-05-31")).toEqual([2024, 2025, 2026, 2027, 2028, 2029]);
  });
  it("Rajya Sabha, six years from April: six financial years", () => {
    expect(termYears("2026-04-03", "2032-04-02")).toHaveLength(7);
    expect(termYears("2026-04-01", "2032-03-31")).toHaveLength(6);
  });
});

describe("the Meenara stadium example (₹1,00,000)", () => {
  it("sanctioned, nothing spent: the whole ₹1,00,000 is used and still needed", () => {
    const meenara = work({ sanctioned: L });
    const y = yearFigures(fund(), [meenara], { mode: "none" }, 2026);
    expect(y).toMatchObject({ limit: 40 * L, used: L, spent: 0, needed: L, balance: 39 * L });
    expect(categoryFigures(sports, [meenara], { mode: "none" }, term, 2026)).toMatchObject({ used: L, balance: 9 * L });
  });
});

describe("committed", () => {
  it("spent is part of the sanctioned amount, never taken off twice", () => {
    const w = work({ sanctioned: 4.5 * L, spent: 1.8 * L });
    expect(committed(w)).toBe(4.5 * L);
    const y = yearFigures(fund(), [w], { mode: "none" }, 2026);
    expect(y.used).toBe(4.5 * L);
    expect(y.needed).toBe(2.7 * L);
    expect(y.balance).toBe(35.5 * L);
  });
  it("a work finished under budget gives the difference back once its bill is passed", () => {
    const open = work({ sanctioned: 6 * L, spent: 5.85 * L, closed: false });
    expect(yearFigures(fund(), [open], { mode: "none" }, 2026).balance).toBe(34 * L);
    const closed = { ...open, closed: true };
    expect(yearFigures(fund(), [closed], { mode: "none" }, 2026).balance).toBe(34.15 * L);
    expect(yearFigures(fund(), [closed], { mode: "none" }, 2026).needed).toBe(0);
  });
  it("a work over budget uses what was spent, and the fund can go over: shown, not refused", () => {
    const over = work({ sanctioned: 30 * L, spent: 45 * L, closed: true });
    const y = yearFigures(fund(), [over], { mode: "none" }, 2026);
    expect(y.used).toBe(45 * L);
    expect(y.balance).toBe(-5 * L);
  });
});

describe("earlier spending", () => {
  it("a term begun two years ago, only a total: in the term and the year, never in a category", () => {
    const earlier: Earlier = { mode: "total", all: 62 * L, thisYear: 5 * L, fy: 2026 };
    const w = work({ sanctioned: 2 * L });
    expect(termFigures(fund(), [w], earlier, term)).toMatchObject({ limit: 240 * L, used: 64 * L, spent: 62 * L, balance: 176 * L, workedOut: true });
    expect(yearFigures(fund(), [w], earlier, 2026)).toMatchObject({ used: 7 * L, spent: 5 * L, balance: 33 * L });
    const c = categoryFigures(sports, [w], earlier, term, 2026);
    expect(c.used).toBe(2 * L);
    expect(c.earlierUnsplit).toBe(true);
  });
  it("the same by category: each category gets its own, the unknown part only the fund", () => {
    const earlier: Earlier = {
      mode: "byCategory",
      fy: 2026,
      byCategory: { sports: { all: 20 * L, thisYear: 3 * L }, health: { all: 30 * L, thisYear: 1 * L, withinDates: 12 * L } },
      unknown: { all: 12 * L, thisYear: 1 * L },
    };
    expect(termFigures(fund(), [], earlier, term).used).toBe(62 * L);
    expect(yearFigures(fund(), [], earlier, 2026).used).toBe(5 * L);
    expect(categoryFigures(sports, [], earlier, term, 2026)).toMatchObject({ used: 3 * L, balance: 7 * L, earlierUnsplit: false });
    const health: Category = { id: "health", amount: 15 * L, period: { kind: "dates", from: "2025-08-01", to: "2028-07-31" } };
    expect(categoryFigures(health, [], earlier, term, 2026)).toMatchObject({ used: 12 * L, balance: 3 * L });
    const sportsTerm: Category = { ...sports, period: { kind: "term" } };
    expect(categoryFigures(sportsTerm, [], earlier, term, 2026).used).toBe(20 * L);
  });
  it("the change of financial year: last year's 'this year' part stops counting", () => {
    const earlier: Earlier = { mode: "total", all: 62 * L, thisYear: 5 * L, fy: 2026 };
    expect(yearFigures(fund(), [], earlier, 2026).used).toBe(5 * L);
    expect(yearFigures(fund(), [], earlier, 2027).used).toBe(0);
    expect(termFigures(fund(), [], earlier, term).used).toBe(62 * L);
  });
  it("a part more than its total is a problem", () => {
    expect(earlierProblem({ mode: "total", all: L, thisYear: 2 * L, fy: 2026 })).toBe("partOverTotal");
    expect(earlierProblem({ mode: "byCategory", fy: 2026, byCategory: { a: { all: L, thisYear: 0, withinDates: 2 * L } }, unknown: { all: 0, thisYear: 0 } })).toBe("partOverTotal");
    expect(earlierProblem({ mode: "total", all: 2 * L, thisYear: L, fy: 2026 })).toBeNull();
  });
});

describe("a category", () => {
  it("with its own dates counts only works from inside them", () => {
    const health: Category = { id: "health", amount: 15 * L, period: { kind: "dates", from: "2025-08-01", to: "2028-07-31" } };
    const inside = work({ categoryId: "health", since: "2025-09-10", fy: 2025, sanctioned: 9 * L });
    const outside = work({ categoryId: "health", since: "2028-09-01", fy: 2028, sanctioned: 3 * L });
    const f = categoryFigures(health, [inside, outside], { mode: "none" }, term, 2026);
    expect(f.works.map((w) => w.id)).toEqual([inside.id]);
    expect(f.balance).toBe(6 * L);
  });
  it("by year counts only the year's works; without an amount it has no balance", () => {
    const a = work({ fy: 2025, sanctioned: 2 * L });
    const b = work({ fy: 2026, sanctioned: 3 * L });
    expect(categoryFigures(sports, [a, b], { mode: "none" }, term, 2026).used).toBe(3 * L);
    expect(categoryFigures({ ...sports, amount: null }, [a, b], { mode: "none" }, term, 2026)).toMatchObject({ limit: null, balance: null, used: 3 * L });
  });
});

describe("limits and the carry from year to year", () => {
  it("term limit worked out from every year the term touches, and says which are missing", () => {
    expect(termLimitOf(fund(), term)).toEqual({ amount: 240 * L, workedOut: true, missingYears: [] });
    expect(termLimitOf(fund({ yearly: { 2026: 40 * L } }), term).missingYears).toEqual([2024, 2025, 2027, 2028, 2029]);
    expect(termLimitOf(fund({ yearly: {} }), term).amount).toBeNull();
    expect(termLimitOf(fund({ termLimit: 200 * L }), term)).toEqual({ amount: 200 * L, workedOut: false, missingYears: [] });
  });
  it("carry forward: an unused balance moves on; worked out again from the start", () => {
    const f = fund({ carryForward: true, opening: { fy: 2025, amount: 1.5 * L } });
    const old = work({ fy: 2025, sanctioned: 30 * L });
    const y = yearFigures(f, [old], { mode: "none" }, 2026);
    expect(y.carriedIn).toBe(11.5 * L); // 40 + 1.5 - 30
    expect(y.limit).toBe(51.5 * L);
    // That old work finishes under budget: the later year changes too.
    const closed = { ...old, spent: 25 * L, closed: true };
    expect(yearFigures(f, [closed], { mode: "none" }, 2026).carriedIn).toBe(16.5 * L);
  });
  it("without carry forward the next year starts from its own limit", () => {
    const f = fund({ opening: { fy: 2025, amount: 0 } });
    expect(yearFigures(f, [work({ fy: 2025, sanctioned: 10 * L })], { mode: "none" }, 2026)).toMatchObject({ carriedIn: 0, limit: 40 * L });
  });
  it("a year over its limit: taken from the next year only when that switch is on", () => {
    const over = work({ fy: 2025, sanctioned: 45 * L });
    expect(yearFigures(fund({ opening: { fy: 2025, amount: 0 }, overTakesNext: true }), [over], { mode: "none" }, 2026)).toMatchObject({ carriedIn: -5 * L, limit: 35 * L });
    expect(yearFigures(fund({ opening: { fy: 2025, amount: 0 }, overTakesNext: false, carryForward: true }), [over], { mode: "none" }, 2026)).toMatchObject({ carriedIn: 0, limit: 40 * L });
  });
  it("still to pay for works of earlier years is shown, not taken off this year's balance", () => {
    const old = work({ fy: 2025, sanctioned: 6 * L, spent: 2 * L });
    const oldClosed = work({ fy: 2025, sanctioned: 6 * L, spent: 5 * L, closed: true });
    const y = yearFigures(fund(), [old, oldClosed], { mode: "none" }, 2026);
    expect(y.stillToPayEarlier).toBe(4 * L);
    expect(y.balance).toBe(40 * L);
  });
  it("a year with no limit given has no balance", () => {
    expect(yearFigures(fund({ yearly: {} }), [], { mode: "none" }, 2026)).toMatchObject({ limit: null, balance: null });
  });
});

describe("Scheduled Caste and Scheduled Tribe areas", () => {
  it("share of the year's limit", () => {
    const ws = [{ ...work({ sanctioned: 6 * L }), area: "sc" as const }, { ...work({ sanctioned: 2 * L }), area: "st" as const }, { ...work({ sanctioned: 9 * L }), area: null }];
    expect(areaShare(ws, 2026, 40 * L)).toEqual({ sc: { amount: 6 * L, percent: 15, aim: 15 }, st: { amount: 2 * L, percent: 5, aim: 7.5 } });
  });
});

describe("rupees", () => {
  it("reads what people type, with commas", () => {
    expect(parseRupees("1,00,000")).toBe(L);
    expect(parseRupees("₹ 1,00,000.5")).toBe(L + 50);
    expect(parseRupees("100000")).toBe(L);
    expect(parseRupees("-5")).toBeNull();
    expect(parseRupees("1e5")).toBeNull();
    expect(parseRupees("")).toBeNull();
  });
  it("shows Indian grouping", () => {
    expect(rupees(12_25_000_00)).toBe("₹12,25,000");
    expect(rupees(-5 * L)).toBe("₹5,00,000");
  });
});

describe("what one amount covers is the office's choice (DECISIONS 24)", () => {
  const two = { years: 2, from: 2024 } as const;
  const whole = { years: 0, from: null } as const;
  const years = termYears(term.from, term.to);
  it("the periods of a term, their names and last days", () => {
    expect(periodStarts(two, years)).toEqual([2024, 2026, 2028]);
    expect(periodLabel(two, 2027)).toBe("2026-28");
    expect(periodEnd(two, 2026)).toBe("2028-03-31");
    expect(periodStarts({ years: 3, from: 2024 }, years)).toEqual([2024, 2027]);
    expect(periodLabel({ years: 3, from: 2024 }, 2026)).toBe("2024-27");
    expect(periodLabel(whole, 2026)).toBe("");
    expect(periodEnd(whole, 2026)).toBeNull();
  });
  it("two years: works of both years draw on one amount, also in the second year", () => {
    const f = fund({ span: two, yearly: { 2024: 80 * L, 2026: 90 * L, 2028: 80 * L } });
    const works = [work({ fy: 2025, sanctioned: 7 * L }), work({ fy: 2026, sanctioned: 10 * L }), work({ fy: 2027, sanctioned: 20 * L })];
    for (const fy of [2026, 2027]) expect(yearFigures(f, works, { mode: "none" }, fy)).toMatchObject({ limit: 90 * L, used: 30 * L, balance: 60 * L, stillToPayEarlier: 7 * L });
    expect(termLimitOf(f, term)).toMatchObject({ amount: 250 * L, workedOut: true, missingYears: [] });
    expect(categoryFigures(sports, works, { mode: "none" }, term, 2027, two)).toMatchObject({ used: 30 * L });
  });
  it("two years: what is left goes to the next two, and money before the app stays in its period", () => {
    const f = fund({ span: two, yearly: { 2024: 80 * L, 2026: 90 * L }, carryForward: true, opening: { fy: 2025, amount: 5 * L } });
    const earlier: Earlier = { mode: "total", all: 60 * L, thisYear: 50 * L, fy: 2025 };
    expect(yearFigures(f, [], earlier, 2024)).toMatchObject({ limit: 85 * L, used: 50 * L, balance: 35 * L });
    expect(yearFigures(f, [], earlier, 2027)).toMatchObject({ carriedIn: 35 * L, limit: 125 * L, used: 0 });
  });
  it("one amount for the whole term: every work and all earlier money count, no year limit", () => {
    const f = fund({ span: whole, termLimit: 500 * L });
    const works = [work({ fy: 2024, sanctioned: 100 * L }), work({ fy: 2027, sanctioned: 50 * L })];
    const earlier: Earlier = { mode: "total", all: 20 * L, thisYear: 0, fy: 2025 };
    const y = yearFigures(f, works, earlier, 2026);
    expect(y).toMatchObject({ limit: 500 * L, used: 170 * L, balance: 330 * L, carriedIn: 0, stillToPayEarlier: 0 });
    expect(termFigures(f, works, earlier, term)).toMatchObject({ limit: y.limit, used: y.used, balance: y.balance });
    // Not typed yet: no limit is made up from amounts by year kept from before.
    expect(termLimitOf(fund({ span: whole }), term)).toEqual({ amount: null, workedOut: false, missingYears: [] });
    expect(categoryFigures(sports, works.map((w) => ({ ...w, categoryId: "sports" })), { mode: "none" }, term, 2026, whole)).toMatchObject({ used: 150 * L });
  });
});
