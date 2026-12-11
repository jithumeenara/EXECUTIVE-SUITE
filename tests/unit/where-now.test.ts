import { describe, expect, it } from "vitest";
import { nextProgramme, whereNow, type WhereJourney, type WhereProgramme } from "@/lib/where-now";

const ist = (s: string) => new Date(`2026-12-11T${s}:00+05:30`);
const prog = (id: string, start: string, endAt: string, status: WhereProgramme["status"], markedAt: string | null = null, venue = `Venue ${id}`): WhereProgramme => ({
  id,
  title: `Programme ${id}`,
  start: ist(start),
  officialEnd: ist(endAt),
  expectedEnd: null,
  venueName: venue,
  status,
  markedAt: markedAt ? ist(markedAt) : null,
});
const trip = (id: string, to: string, departed: string | null, arrived: string | null, toProgrammeId: string | null = null): WhereJourney => ({
  id,
  origin: "Varkala",
  destination: to,
  toProgrammeId,
  plannedArrival: ist("12:30"),
  actualDeparture: departed ? ist(departed) : null,
  actualArrival: arrived ? ist(arrived) : null,
});

describe("where the executive is now (from what was marked)", () => {
  it("at the programme marked started, with its venue and end", () => {
    const w = whereNow([prog("a", "09:00", "10:00", "ONGOING", "09:05")], [], ist("09:30"));
    expect(w).toMatchObject({ kind: "at", programmeId: "a", venue: "Venue a", overdue: false });
  });

  it("flags a programme still marked started long after its end", () => {
    const w = whereNow([prog("a", "09:00", "10:00", "ONGOING", "09:05")], [], ist("10:45"));
    expect(w).toMatchObject({ kind: "at", overdue: true });
  });

  it("the most recent mark wins: departed after the programme finished means on the way", () => {
    const w = whereNow([prog("a", "09:00", "10:00", "COMPLETED", "10:05"), prog("b", "13:00", "14:00", "CONFIRMED")], [trip("j", "Vadakara", "10:15", null, "b")], ist("11:00"));
    expect(w).toMatchObject({ kind: "travelling", to: "Vadakara", programmeId: "b", journeyId: "j" });
  });

  it("arrived at the destination after travelling", () => {
    const w = whereNow([prog("a", "09:00", "10:00", "COMPLETED", "10:05")], [trip("j", "Vadakara", "10:15", "12:20")], ist("12:40"));
    expect(w).toMatchObject({ kind: "arrived", place: "Vadakara" });
  });

  it("marked en route counts as travelling to that programme's venue", () => {
    const w = whereNow([prog("a", "11:00", "12:00", "EN_ROUTE", "10:20")], [], ist("10:30"));
    expect(w).toMatchObject({ kind: "travelling", to: "Venue a", programmeId: "a" });
  });

  it("after the last programme is completed: finished there", () => {
    const w = whereNow([prog("a", "09:00", "10:00", "COMPLETED", "09:50")], [], ist("15:00"));
    expect(w).toMatchObject({ kind: "finished", programmeId: "a" });
  });

  it("nothing marked: the schedule says where they should be, or nothing", () => {
    expect(whereNow([prog("a", "09:00", "10:00", "CONFIRMED")], [], ist("09:30"))).toMatchObject({ kind: "scheduled", programmeId: "a", last: null });
    expect(whereNow([prog("a", "09:00", "10:00", "CONFIRMED")], [], ist("08:00"))).toEqual({ kind: "none" });
    // Cancelled programmes never count.
    expect(whereNow([prog("a", "09:00", "10:00", "CANCELLED")], [], ist("09:30"))).toEqual({ kind: "none" });
  });

  it("finished earlier, and the next programme is on now but not marked: should be there", () => {
    const w = whereNow([prog("a", "09:00", "10:00", "COMPLETED", "10:05"), prog("b", "13:00", "14:00", "CONFIRMED")], [], ist("13:20"));
    expect(w).toMatchObject({ kind: "scheduled", programmeId: "b", last: { kind: "finished", programmeId: "a" } });
    // But a departure after the programme should have started is newer news: on the way.
    expect(whereNow([prog("b", "13:00", "14:00", "CONFIRMED")], [{ ...trip("j", "Vadakara", "13:10", null, "b"), plannedArrival: ist("13:45") }], ist("13:20"))).toMatchObject({ kind: "travelling", overdue: false });
  });

  it("a programme that ran over and finished after the next one began still shows the next one", () => {
    const w = whereNow([prog("a", "09:00", "10:00", "COMPLETED", "10:05"), prog("b", "10:00", "11:00", "CONFIRMED")], [], ist("10:20"));
    expect(w).toMatchObject({ kind: "scheduled", programmeId: "b", last: { kind: "finished", programmeId: "a" } });
  });

  it("started but never completed: once the next programme is on, that one shows", () => {
    const list = [prog("a", "09:00", "10:00", "ONGOING", "09:05"), prog("c", "13:00", "14:00", "CONFIRMED")];
    expect(whereNow(list, [], ist("13:20"))).toMatchObject({ kind: "scheduled", programmeId: "c", last: { kind: "at", programmeId: "a", overdue: true } });
    // Before that, it still says at A (flagged).
    expect(whereNow(list, [], ist("12:00"))).toMatchObject({ kind: "at", programmeId: "a", overdue: true });
  });

  it("recording in the evening that a morning programme took place does not hide what is on now", () => {
    const w = whereNow([prog("a", "09:00", "10:00", "COMPLETED", "17:00"), prog("c", "16:30", "18:00", "CONFIRMED")], [], ist("17:05"));
    expect(w).toMatchObject({ kind: "scheduled", programmeId: "c" });
    // And without anything on now it says finished, with no misleading "marked at 17:00".
    expect(whereNow([prog("a", "09:00", "10:00", "COMPLETED", "17:00")], [], ist("17:05"))).toMatchObject({ kind: "finished", at: null });
  });

  it("on the way long past the expected arrival is flagged; a cancelled target is not named", () => {
    const w = whereNow([prog("b", "13:00", "14:00", "CANCELLED")], [trip("j", "Vadakara", "10:15", null, "b")], ist("13:30"));
    expect(w).toMatchObject({ kind: "travelling", overdue: true, programmeId: null });
  });

  it("a mark in the future (clock skew) is ignored", () => {
    expect(whereNow([], [trip("j", "Kollam", "11:00", null)], ist("10:00"))).toEqual({ kind: "none" });
  });

  it("next programme skips the one they are at and anything finished or cancelled", () => {
    const list = [prog("a", "09:00", "10:00", "COMPLETED"), prog("b", "11:00", "12:00", "CANCELLED"), prog("c", "13:00", "14:00", "CONFIRMED")];
    expect(nextProgramme(list, ist("09:30"))?.id).toBe("c");
    expect(nextProgramme(list, ist("13:30"))).toBeNull();
    expect(nextProgramme([prog("x", "11:00", "12:00", "EN_ROUTE")], ist("10:30"), "x")).toBeNull();
  });
});
