import { describe, expect, it } from "vitest";
import { away, liveFor, liveUntil, pointText, readPoint, type LiveDay, type LiveTrip } from "@/lib/live-location";

const at = (t: string) => new Date(`2027-03-04T${t}:00+05:30`);
const trip = (executiveId: string, departs: string, x: Partial<LiveTrip> = {}): LiveTrip => ({ executiveId, departs: at(departs), left: null, arrived: null, mine: true, ...x });
const day = (x: Partial<LiveDay>): LiveDay => ({ trips: [], people: [], self: [], ...x });

describe("live location: whose day it belongs to", () => {
  it("the trip under way comes first, then the next one; another executive's is never taken by mistake", () => {
    const trips = [trip("a", "08:00", { left: at("08:00"), arrived: at("09:00") }), trip("b", "10:00", { left: at("10:05") }), trip("c", "10:10")];
    expect(liveFor(day({ trips }), at("10:15"))).toEqual({ executiveId: "b", role: "driver" });
    expect(liveFor(day({ trips: trips.map((t) => ({ ...t, left: t.left ?? t.departs, arrived: at("11:00") })) }), at("11:10"))).toEqual({ none: "over" });
    expect(liveFor(day({ trips: [trip("c", "18:00"), trip("b", "12:00")] }), at("11:10"))).toEqual({ executiveId: "b", role: "driver" });
  });
  it("a person of the day: only within their time, and until the day's last trip has arrived", () => {
    const on = { executiveId: "a", from: at("14:00"), until: at("18:00") };
    const going = [trip("a", "09:00", { mine: false })];
    expect(liveFor(day({ people: [on], trips: going }), at("12:00"))).toEqual({ none: "not-today" });
    expect(liveFor(day({ people: [on], trips: going }), at("13:30"))).toEqual({ executiveId: "a", role: "with" });
    expect(liveFor(day({ people: [on], trips: going }), at("18:00"))).toEqual({ none: "not-today" });
    expect(liveFor(day({ people: [on], trips: [trip("a", "09:00", { mine: false, left: at("09:00"), arrived: at("10:00") })] }), at("15:00"))).toEqual({ none: "over" });
    // A day with no trips in the app: until their time ends.
    expect(liveFor(day({ people: [on] }), at("15:00"))).toEqual({ executiveId: "a", role: "with" });
  });
  it("somebody else's trip does not make them its driver; nobody's day is refused", () => {
    expect(liveFor(day({}), at("10:00"))).toEqual({ none: "not-today" });
    expect(liveFor(day({ self: ["me"], trips: [trip("me", "09:00", { mine: false })] }), at("10:00"))).toEqual({ executiveId: "me", role: "self" });
  });
});

describe("live location: a sharing belongs to the day it began", () => {
  const next = (t: string) => new Date(`2027-03-05T${t}:00+05:30`);
  const evening = at("19:00");
  it("after midnight it does not come back by itself, for the executive or the usual driver", () => {
    expect(liveFor(day({ self: ["a"] }), next("00:05"), evening)).toEqual({ none: "over" });
    expect(liveFor(day({ people: [{ executiveId: "a", from: null, until: null }] }), next("00:05"), evening)).toEqual({ none: "over" });
    expect(liveFor(day({ trips: [{ ...trip("a", "19:00"), departs: next("09:00") }] }), next("00:05"), evening)).toEqual({ none: "over" });
  });
  it("a trip under way past midnight keeps it, only for that executive, until it has arrived", () => {
    const late = trip("a", "23:00", { left: at("23:05") });
    expect(liveFor(day({ self: ["a"], trips: [{ ...late, mine: false }] }), next("00:30"), evening)).toEqual({ executiveId: "a", role: "self" });
    expect(liveFor(day({ trips: [late] }), next("00:30"), evening)).toEqual({ executiveId: "a", role: "driver" });
    expect(liveFor(day({ people: [{ executiveId: "b", from: null, until: null }], trips: [late] }), next("00:30"), evening)).toEqual({ executiveId: "a", role: "driver" });
    expect(liveFor(day({ self: ["a"], trips: [{ ...late, mine: false, arrived: next("00:40") }] }), next("00:45"), evening)).toEqual({ none: "over" });
  });
  it("one begun that same day counts as before", () => {
    expect(liveFor(day({ self: ["a"] }), at("20:00"), evening)).toEqual({ executiveId: "a", role: "self" });
  });
});

describe("live location: until when", () => {
  it("Telegram's own time, at most 12 hours, and nothing once it is stopped", () => {
    expect(liveUntil(at("10:00"), 3600, at("10:30"))).toEqual(at("11:00"));
    expect(liveUntil(at("10:00"), 3600, at("11:00"))).toBeNull();
    expect(liveUntil(at("10:00"), 0x7fffffff, at("10:30"))).toEqual(at("22:00"));
    expect(liveUntil(at("10:00"), undefined, at("10:30"))).toBeNull();
  });
});

describe("live location: the position", () => {
  it("is kept to a metre or so, and only a whole one is read back", () => {
    expect(readPoint(pointText({ latitude: 8.893212, longitude: -76.614099 }))).toEqual({ latitude: 8.89321, longitude: -76.6141 });
    for (const bad of [null, "", "8.9,76.6", "8.89321,76.61410;x", "NaN,NaN"]) expect(readPoint(bad)).toBeNull();
  });
  it("the way that is left is a rough one; close by it says so", () => {
    const hall = { latitude: 8.8932, longitude: 76.6141 };
    expect(away(hall, hall)).toBeNull();
    const far = away({ latitude: 8.5241, longitude: 76.9366 }, hall)!;
    expect(far.km).toBeGreaterThan(60);
    expect(far.minutes % 5).toBe(0);
  });
});
