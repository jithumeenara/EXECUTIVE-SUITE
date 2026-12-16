import { describe, expect, it } from "vitest";
import { buildActionQueue } from "@/lib/action-queue";
import { confirmState, dayFingerprint, type ConfirmInput, type ConfirmJourney, type ConfirmProgramme } from "@/lib/day-confirm";

const at = (hhmm: string) => new Date(`2026-12-17T${hhmm}:00+05:30`);
const prog = (over: Partial<ConfirmProgramme> = {}): ConfirmProgramme => ({ id: "a", title: "Meeting", officialStart: at("10:00"), officialEnd: at("11:00"), venueId: "v1", venue: { name: "Hall", address: null, latitude: 9, longitude: 76.5 }, status: "PLANNED", breakAfter: null, ...over });
const leg = { mode: "ROAD_OWN_CAR", fromPlace: "Office", toPlace: "Hall", departAt: at("09:00"), arriveAt: at("09:40"), reference: null, driverId: "d1", driverName: "Suresh", vehicleNumber: "KL 01", pickupPoint: null };
const trip = (over: Partial<ConfirmJourney> = {}): ConfirmJourney => ({ id: "j", origin: "Office", destination: "Hall", fromProgrammeId: null, toProgrammeId: "a", plannedDeparture: at("09:00"), plannedArrival: at("09:40"), segments: [leg], ...over });
const day = (over: Partial<ConfirmInput> = {}): ConfirmInput => ({ programmes: [prog()], journeys: [trip()], estimates: {}, ...over });
const base = dayFingerprint(day(), "u:x//");

describe("what is confirmed on a day", () => {
  it("a change the office should look at again gives another fingerprint", () => {
    const changed: [string, string | null][] = [
      ["title", dayFingerprint(day({ programmes: [prog({ title: "Other" })] }), "u:x//")],
      ["time", dayFingerprint(day({ programmes: [prog({ officialStart: at("10:15") })] }), "u:x//")],
      ["end", dayFingerprint(day({ programmes: [prog({ officialEnd: at("11:30") })] }), "u:x//")],
      ["place", dayFingerprint(day({ programmes: [prog({ venueId: "v2" })] }), "u:x//")],
      ["place corrected", dayFingerprint(day({ programmes: [prog({ venue: { name: "Hall", address: null, latitude: 9.4, longitude: 76.5 } })] }), "u:x//")],
      ["cancelled", dayFingerprint(day({ programmes: [prog({ status: "CANCELLED" })] }), "u:x//")],
      ["added", dayFingerprint(day({ programmes: [prog(), prog({ id: "b" })] }), "u:x//")],
      ["tea", dayFingerprint(day({ programmes: [prog({ breakAfter: { minutes: 15, place: null } })] }), "u:x//")],
      ["trip gone", dayFingerprint(day({ journeys: [] }), "u:x//")],
      ["driver", dayFingerprint(day({ journeys: [trip({ segments: [{ ...leg, driverId: "d2", driverName: "Renjith" }] })] }), "u:x//")],
      ["own travel time", dayFingerprint(day({ estimates: { "a>b": { source: "own", minutes: 50 } } }), "u:x//")],
      ["people", dayFingerprint(day(), "u:x// d:y//")],
    ];
    for (const [what, f] of changed) expect(f, what).not.toBe(base);
    expect(new Set(changed.map(([, f]) => f)).size).toBe(changed.length);
  });

  it("marking what happened, an idea in draft, an estimate or the order of reading changes nothing", () => {
    for (const status of ["CONFIRMED", "EN_ROUTE", "ONGOING", "COMPLETED"] as const) expect(dayFingerprint(day({ programmes: [prog({ status })] }), "u:x//"), status).toBe(base);
    expect(dayFingerprint(day({ programmes: [prog(), prog({ id: "z", status: "DRAFT" })] }), "u:x//")).toBe(base);
    expect(dayFingerprint(day({ estimates: { "a>b": { source: "distance", minutes: 50 } } }), "u:x//")).toBe(base);
    const two = [prog(), prog({ id: "b" })];
    expect(dayFingerprint(day({ programmes: two }), "")).toBe(dayFingerprint(day({ programmes: [...two].reverse() }), ""));
  });

  it("an empty day has nothing to confirm; emptied after it was confirmed, it has changed", () => {
    expect(dayFingerprint(day({ programmes: [], journeys: [] }), "u:x//")).toBeNull();
    expect(dayFingerprint(day({ programmes: [prog({ status: "DRAFT" }), prog({ id: "b", status: "POSTPONED" })], journeys: [] }), "")).toBeNull();
    expect(confirmState(null, null)).toBe("open");
    expect(confirmState(null, "x")).toBe("open");
    expect(confirmState("x", "x")).toBe("confirmed");
    expect(confirmState("x", "y")).toBe("changed");
    expect(confirmState("x", null)).toBe("changed");
  });

  it("Needs you asks about tomorrow until it is confirmed, only the office", () => {
    const ask = (state: "open" | "confirmed" | "changed", canManage = true) =>
      buildActionQueue({ programmes: [], pickups: [], criticalConflicts: 0, overdueTasks: 0, now: at("17:00"), canManage, tomorrow: { state, date: "2026-12-18", programmes: 2 } });
    expect(ask("open")).toEqual([{ kind: "tomorrow", date: "2026-12-18", programmes: 2, changed: false }]);
    expect(ask("changed")).toMatchObject([{ kind: "tomorrow", changed: true }]);
    expect(ask("confirmed")).toEqual([]);
    expect(ask("open", false)).toEqual([]);
  });
});
