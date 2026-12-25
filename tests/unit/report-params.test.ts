import { describe, expect, it } from "vitest";
import { periodOf, readReportQuery, reportHref, shiftAt } from "@/lib/report-params";

const TODAY = "2026-12-25";
const TERM = { from: "2024-06-04", to: "2029-06-03" };

describe("the address of the report page", () => {
  it("uses the usual values when nothing is given", () => {
    expect(readReportQuery({}, TODAY, false)).toEqual({ r: null, p: "month", at: TODAY, d: TODAY, print: false });
  });

  it("reads good values, the first of a repeated one", () => {
    const q = readReportQuery({ r: ["funds", "day"], p: "year", at: "2026-02-10", d: "2026-12-01", print: "1" }, TODAY, true);
    expect(q).toEqual({ r: "funds", p: "year", at: "2026-02-10", d: "2026-12-01", print: true });
    expect(readReportQuery(new URLSearchParams("r=answers&p=term"), TODAY, true)).toMatchObject({ r: "answers", p: "term" });
  });

  it("drops a wrong value on the page, refuses it on the download", () => {
    const bad = { r: "../../etc", p: "week", at: "2026-02-31", d: "x", print: "yes" };
    expect(readReportQuery(bad, TODAY, false)).toEqual({ r: null, p: "month", at: TODAY, d: TODAY, print: false });
    for (const [k, v] of Object.entries(bad)) expect(readReportQuery({ [k]: v }, TODAY, true), k).toBeNull();
    expect(readReportQuery({ d: "1999-01-01" }, TODAY, true)).toBeNull();
    expect(readReportQuery({ r: "day;drop" }, TODAY, true)).toBeNull();
  });

  it("makes addresses that carry only what is not usual", () => {
    expect(reportHref("/reports", { p: "month", at: TODAY, d: TODAY }, TODAY)).toBe("/reports");
    expect(reportHref("/reports", { r: "funds", p: "year", at: "2026-02-10", d: TODAY, print: true }, TODAY)).toBe("/reports?r=funds&p=year&at=2026-02-10&print=1");
    expect(reportHref("/api/reports", { r: "day", d: "2026-12-01" }, TODAY)).toBe("/api/reports?r=day&d=2026-12-01");
  });
});

describe("periods", () => {
  it("a month runs from its first to its last day, in any month", () => {
    expect(periodOf("month", "2026-12-25", TODAY, TERM)).toEqual({ kind: "month", from: "2026-12-01", to: "2026-12-31", fy: 2026 });
    expect(periodOf("month", "2028-02-10", TODAY, TERM)).toMatchObject({ from: "2028-02-01", to: "2028-02-29", fy: 2027 });
    expect(periodOf("month", "2026-03-31", TODAY, null)).toMatchObject({ from: "2026-03-01", to: "2026-03-31", fy: 2025 });
  });

  it("a year is April to March", () => {
    expect(periodOf("year", "2027-03-31", TODAY, TERM)).toEqual({ kind: "year", from: "2026-04-01", to: "2027-03-31", fy: 2026 });
    expect(periodOf("year", "2027-04-01", TODAY, TERM)).toMatchObject({ from: "2027-04-01", to: "2028-03-31", fy: 2027 });
  });

  it("the term is the member's term; none without one; its year is the one it has reached", () => {
    expect(periodOf("term", TODAY, TODAY, TERM)).toEqual({ kind: "term", from: TERM.from, to: TERM.to, fy: 2026 });
    expect(periodOf("term", TODAY, TODAY, null)).toBeNull();
    expect(periodOf("term", TODAY, "2023-01-01", TERM)?.fy).toBe(2024);
    expect(periodOf("term", TODAY, "2031-01-01", TERM)?.fy).toBe(2029);
  });

  it("steps to the month or year before and after; the term has no neighbours", () => {
    expect(shiftAt("month", "2026-12-25", -1)).toBe("2026-11-01");
    expect(shiftAt("month", "2026-12-25", 1)).toBe("2027-01-01");
    expect(shiftAt("month", "2026-01-15", -1)).toBe("2025-12-01");
    expect(shiftAt("year", "2026-12-25", -1)).toBe("2025-04-01");
    expect(shiftAt("year", "2027-02-01", 1)).toBe("2027-04-01");
    expect(shiftAt("term", TODAY, 1)).toBeNull();
  });
});
