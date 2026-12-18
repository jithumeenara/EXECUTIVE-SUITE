import { describe, expect, it } from "vitest";
import { canCloseMonth, canReopenMonth, closedMonthKeys, closeFigures, monthKeyOfDate, monthStartOf, previousMonthKey, touchesClosedMonth } from "@/lib/month-close";

const d = (s: string) => new Date(`${s}T00:00:00Z`);

describe("month keys", () => {
  it("takes the month of a calendar date", () => {
    expect(monthKeyOfDate(d("2026-12-31"))).toBe("2026-12");
    expect(monthKeyOfDate(d("2027-01-01"))).toBe("2027-01");
  });
  it("gives the first day of a month", () => {
    expect(monthStartOf("2026-12")?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(monthStartOf("2026-13")).toBeNull();
    expect(monthStartOf("nonsense")).toBeNull();
  });
  it("steps back across a year", () => {
    expect(previousMonthKey("2027-01")).toBe("2026-12");
    expect(previousMonthKey("2026-12")).toBe("2026-11");
  });
});

describe("touchesClosedMonth", () => {
  const closed = closedMonthKeys(["2026-11-01", "2026-10-01"].map(d));
  it("is true for a date inside a closed month", () => {
    expect(touchesClosedMonth(closed, [d("2026-11-15")])).toBe(true);
  });
  it("is false for an open month", () => {
    expect(touchesClosedMonth(closed, [d("2026-12-01")])).toBe(false);
  });
  it("refuses moving an entry out of a closed month", () => {
    expect(touchesClosedMonth(closed, [d("2026-11-30"), d("2026-12-02")])).toBe(true);
  });
  it("refuses moving an entry into a closed month", () => {
    expect(touchesClosedMonth(closed, [d("2026-12-02"), d("2026-10-02")])).toBe(true);
  });
  it("ignores missing dates", () => {
    expect(touchesClosedMonth(closed, [null, undefined, d("2026-12-02")])).toBe(false);
  });
});

describe("who may close and reopen", () => {
  it("lets approvers close", () => {
    expect(canCloseMonth({ role: "admin", isApprover: true })).toBe(true);
    expect(canCloseMonth({ role: "pa", isApprover: true })).toBe(true);
    expect(canCloseMonth({ role: "pa", isApprover: false })).toBe(false);
    expect(canCloseMonth({ role: "executive", isApprover: false })).toBe(false);
    expect(canCloseMonth({ role: "staff", isApprover: false })).toBe(false);
  });
  it("lets only the Global Admin and Admin reopen", () => {
    expect(canReopenMonth("superadmin")).toBe(true);
    expect(canReopenMonth("admin")).toBe(true);
    expect(canReopenMonth("pa")).toBe(false);
    expect(canReopenMonth("executive")).toBe(false);
    expect(canReopenMonth("staff")).toBe(false);
  });
});

describe("closeFigures", () => {
  it("closing = opening + advances - expenses", () => {
    expect(closeFigures({ opening: 100000, advanceTotal: 50000, expenseTotal: 30000 })).toEqual({ openingPaise: 100000, advancePaise: 50000, expensePaise: 30000, closingPaise: 120000 });
  });
  it("can be negative", () => {
    expect(closeFigures({ opening: 0, advanceTotal: 0, expenseTotal: 500 }).closingPaise).toBe(-500);
  });
});

import { blockingClosedMonth } from "@/lib/month-close";

describe("blockingClosedMonth (a closed month never changes)", () => {
  const closed = ["2026-12", "2026-10"];
  it("blocks the closed month itself", () => {
    expect(blockingClosedMonth(closed, [d("2026-12-15")])).toBe("2026-12");
  });
  it("blocks a month before a closed one and names the nearest closed month after it", () => {
    expect(blockingClosedMonth(closed, [d("2026-11-15")])).toBe("2026-12");
    expect(blockingClosedMonth(closed, [d("2026-09-01")])).toBe("2026-10");
  });
  it("allows a month after the last closed one", () => {
    expect(blockingClosedMonth(closed, [d("2027-01-01")])).toBeNull();
  });
  it("looks at the old and the new date of a move", () => {
    expect(blockingClosedMonth(closed, [d("2027-02-01"), d("2026-11-30")])).toBe("2026-12");
  });
  it("is free when nothing is closed or no date is given", () => {
    expect(blockingClosedMonth([], [d("2026-11-15")])).toBeNull();
    expect(blockingClosedMonth(closed, [null, undefined])).toBeNull();
  });
});
