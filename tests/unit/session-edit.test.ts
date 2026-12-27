import { describe, expect, it } from "vitest";
import { planSession, sessionStart, type SessionDay } from "@/lib/session-edit";

// A whole session of the house changed at once (owner, 26 Dec 2026, UPDATE8 B).
const day = (date: string, more: Partial<SessionDay> = {}): SessionDay => ({ id: date, date, start: "11:00", end: "18:00", quiet: true, began: false, ticket: false, ...more });
const hours = (days: string[], start = "11:00", end = "18:00") => new Map(days.map((d) => [d, { start, end }]));
const week = [day("2026-12-28", { began: true }), day("2026-12-29"), day("2026-12-30", { ticket: true })];

describe("a session changed at once", () => {
  it("nothing changed: nothing to do", () => {
    expect(planSession(week, hours(["2026-12-28", "2026-12-29", "2026-12-30"]), true, "2026-12-28")).toEqual({ add: [], change: [], off: [] });
  });
  it("other hours for all: those that have begun keep theirs", () => {
    const p = planSession(week, hours(["2026-12-28", "2026-12-29", "2026-12-30"], "10:00"), true, "2026-12-28");
    expect(p.change.map((x) => x.date)).toEqual(["2026-12-29", "2026-12-30"]);
    expect(p.change[0]).toMatchObject({ start: "10:00", end: "18:00" });
    expect(p.off).toEqual([]);
  });
  it("a day left out, ended earlier, or longer; never a day that is over", () => {
    const p = planSession(week, hours(["2026-12-30", "2026-12-31"]), true, "2026-12-28");
    expect(p.off.map((x) => x.date)).toEqual(["2026-12-29"]);
    expect(p.add).toEqual([{ date: "2026-12-31", start: "11:00", end: "18:00" }]);
    // A day of the past is not added either.
    expect(planSession(week, hours(["2026-12-25", "2026-12-28", "2026-12-29", "2026-12-30"]), true, "2026-12-28").add).toEqual([]);
  });
  it("only the messages switched", () => {
    expect(planSession(week, hours(["2026-12-28", "2026-12-29", "2026-12-30"]), false, "2026-12-28").change).toHaveLength(2);
  });
  it("the tick for messages not moved: a day that differs keeps its own (security review, M2)", () => {
    const one = [day("2026-12-29"), day("2026-12-30", { quiet: false })];
    expect(planSession(one, hours(["2026-12-29", "2026-12-30"]), null, "2026-12-28").change).toEqual([]);
    expect(planSession(one, hours(["2026-12-29", "2026-12-30"], "10:00"), null, "2026-12-28").change.map((x) => x.quiet)).toEqual([true, false]);
  });
  it("the form opens with the session as it is", () => {
    const s = sessionStart([day("2026-12-28"), day("2026-12-29", { start: "10:00" }), day("2026-12-31"), day("2027-01-02")]);
    expect(s).toMatchObject({ from: "2026-12-28", until: "2027-01-02", time: "11:00", end: "18:00", weekdays: false });
    expect(s.own).toEqual({ "2026-12-29": { time: "10:00", end: "18:00" } });
    expect(s.off).toEqual(["2026-12-30", "2027-01-01"]);
    expect(sessionStart([day("2026-12-31"), day("2027-01-04")])).toMatchObject({ weekdays: true, off: ["2027-01-01"] });
  });
});
