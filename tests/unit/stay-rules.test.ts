import { describe, expect, it } from "vitest";
import { MAX_NIGHTS, isStayKind, nightBefore, nightsOf } from "@/lib/stay-rules";
import { addDaysKey } from "@/lib/time";

describe("where a day starts (DECISIONS 28)", () => {
  const today = "2026-12-25";
  it("a day starts where the night before was spent, also over a new year", () => {
    expect(nightBefore("2026-12-25")).toBe("2026-12-24");
    expect(nightBefore("2027-01-01")).toBe("2026-12-31");
  });
  it("lists every night, one or several", () => {
    expect(nightsOf("2026-12-25", "2026-12-25", today)).toEqual(["2026-12-25"]);
    expect(nightsOf("2026-12-30", "2027-01-02", today)).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(nightsOf(today, addDaysKey(today, MAX_NIGHTS - 1), today)).toHaveLength(MAX_NIGHTS);
  });
  it("refuses dates that cannot be right", () => {
    for (const [a, b] of [["2026-12-25", "2026-12-24"], ["2026-02-30", "2026-03-01"], ["x", "2026-12-25"], [today, ""], [today, addDaysKey(today, MAX_NIGHTS)], ["2020-01-01", "2020-01-02"], ["2030-01-01", "2030-01-01"]]) expect(nightsOf(a, b, today)).toBeNull();
  });
  it("knows its kinds only", () => {
    expect(["home", "office", "away"].every(isStayKind)).toBe(true);
    for (const v of ["hotel", "", null, 1, "toString"]) expect(isStayKind(v)).toBe(false);
  });
});
