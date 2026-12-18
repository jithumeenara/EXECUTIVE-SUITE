import { describe, expect, it } from "vitest";
import { dayAllowed, loginOver, periodAllowed } from "@/lib/staff-access";

describe("a staff login given until a day", () => {
  const day = new Date("2026-12-20T00:00:00Z"); // as a date column is read
  const at = (ist: string) => new Date(`${ist}:00+05:30`);
  it("works the whole last day in India, and that evening past midnight", () => {
    for (const t of ["2026-12-17T10:00", "2026-12-20T00:01", "2026-12-20T23:59", "2026-12-21T03:59"]) expect(loginOver(day, at(t)), t).toBe(false);
  });
  it("is over from four the next morning", () => {
    for (const t of ["2026-12-21T04:00", "2026-12-21T09:00", "2027-01-01T00:00"]) expect(loginOver(day, at(t)), t).toBe(true);
  });
  it("never opens a day after the last one: not the evening before, not after midnight", () => {
    const until = "2026-12-20";
    for (const range of ["TODAY", "TODAY_TOMORROW", "ALL"] as const) {
      for (const today of ["2026-12-20", "2026-12-21"]) {
        expect(dayAllowed({ range, until }, today, "2026-12-20"), `${range} ${today}`).toBe(true);
        expect(dayAllowed({ range, until }, today, "2026-12-21"), `${range} ${today}`).toBe(false);
        expect(dayAllowed({ range, until }, today, "2026-12-22"), `${range} ${today}`).toBe(false);
        // The last evening's programme that runs past midnight is still theirs; the next morning's is not.
        expect(periodAllowed({ range, until }, today, at("2026-12-20T22:00"), at("2026-12-21T01:00"))).toBe(true);
        expect(periodAllowed({ range, until }, today, at("2026-12-21T06:00"), at("2026-12-21T07:00"))).toBe(false);
      }
      expect(dayAllowed({ range, until }, "2026-12-18", "2026-12-18")).toBe(true);
      expect(dayAllowed({ range, until: null }, "2026-12-21", "2026-12-21")).toBe(true);
    }
    expect(dayAllowed({ range: "ALL", until }, "2026-12-18", "2026-01-01")).toBe(true);
  });
  it("without a day it never ends", () => {
    expect(loginOver(null, at("2099-01-01T00:00"))).toBe(false);
    expect(loginOver(undefined, at("2099-01-01T00:00"))).toBe(false);
  });
});
