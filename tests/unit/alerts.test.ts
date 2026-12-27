import { describe, expect, it } from "vitest";
import { waitsForMorning } from "@/lib/alert-due";
import { ALERT_KEYS, AUDIENCES, recipientsFor } from "@/lib/alerts";

// The ten alerts and who gets them by default (REBUILD.md section 7).
describe("alert recipients", () => {
  it("has the alerts of the brief in their order, arrived and left from there, task done, the day's schedule and papers", () => {
    expect([...ALERT_KEYS]).toEqual(["fileStuck", "fileStill", "lastDate", "fundUsed", "yearEnd", "workDone", "weekly", "onTheWay", "leftYet", "arrivedYet", "overYet", "taskDone", "daySheet", "paperEnds", "runningLate", "journey", "journeyNow", "landedYet"]);
  });

  it("has four switches", () => {
    expect([...AUDIENCES]).toEqual(["executive", "pa", "along", "driver"]);
  });

  it("sends to the executive and the PA by default", () => {
    for (const k of ["fileStuck", "fileStill", "fundUsed", "yearEnd", "workDone", "weekly", "onTheWay", "taskDone"] as const) {
      expect(recipientsFor(k)).toEqual({ executive: true, pa: true, along: false, driver: false });
    }
  });

  it("sends the last-date alert to the PA only by default", () => {
    expect(recipientsFor("lastDate")).toEqual({ executive: false, pa: true, along: false, driver: false });
  });

  it("sends 'Left yet?', 'Arrived?' and 'Left from there?' to all four by default", () => {
    for (const k of ["leftYet", "arrivedYet", "overYet"] as const) expect(recipientsFor(k)).toEqual({ executive: true, pa: true, along: true, driver: true });
  });

  it("uses what the Global Admin saved over the default", () => {
    expect(recipientsFor("lastDate", { executive: true, pa: false, along: false, driver: true })).toEqual({ executive: true, pa: false, along: false, driver: true });
  });
});

// Owner, 26 Dec 2026: "no ticket yet" came at 10 at night with "good morning".
describe("messages counted in days", () => {
  const at = (s: string) => new Date(`${s}:00+05:30`);
  const late = at("2026-12-26T22:02");
  it("wait for 8 in the morning when their hour is past", () => {
    expect(waitsForMorning("journey", { day: "2026-12-28" }, at("2026-12-29T00:00"), late)).toBe(true);
    expect(waitsForMorning("workDone", {}, at("2027-01-05T08:00"), at("2026-12-27T07:59"))).toBe(true);
    expect(waitsForMorning("workDone", {}, at("2027-01-05T08:00"), at("2026-12-27T08:00"))).toBe(false);
    expect(waitsForMorning("workDone", {}, at("2027-01-05T08:00"), at("2026-12-27T19:59"))).toBe(false);
  });
  it("do not wait when it is about tomorrow, or would be too late in the morning", () => {
    expect(waitsForMorning("journey", { day: "2026-12-27" }, at("2026-12-28T00:00"), late)).toBe(false);
    expect(waitsForMorning("journey", { departs: at("2026-12-27T06:00").toISOString() }, at("2026-12-27T06:00"), late)).toBe(false);
    expect(waitsForMorning("journey", {}, at("2026-12-27T09:00"), late)).toBe(false);
  });
  it("a file waiting, a last date and a fund used are counted in days too (security review, L3)", () => {
    for (const k of ["fileStuck", "lastDate", "fundUsed"] as const) expect(waitsForMorning(k, {}, at("2027-01-05T08:00"), late)).toBe(true);
  });
  it("those about the minute itself never wait", () => {
    for (const k of ["leftYet", "overYet", "journeyNow", "runningLate", "promise", "daySheet"] as const) expect(waitsForMorning(k, {}, at("2027-01-05T08:00"), late)).toBe(false);
  });
});
