import { describe, expect, it } from "vitest";
import { legTimes, transferChecks, transferNeeded } from "@/lib/leg-delay";
import { travelDefaults, TRAVEL_DEFAULTS } from "@/lib/travel-defaults";

const at = (hhmm: string) => new Date(`2026-12-17T${hhmm}:00+05:30`);
const leg = (mode: string, from: string, to: string, extra: Partial<{ delayMinutes: number; arrivedAt: Date | null }> = {}) => ({ mode, departAt: at(from), arriveAt: at(to), delayMinutes: 0, arrivedAt: null, ...extra });
const d = TRAVEL_DEFAULTS;

describe("time needed to change", () => {
  it("a flight needs its check-in time, a train less, a car none", () => {
    expect(transferNeeded("ROAD_OWN_CAR", "FLIGHT", d)).toBe(90);
    expect(transferNeeded("ROAD_ARRANGED_CAR", "TRAIN", d)).toBe(20);
    expect(transferNeeded("TRAIN", "ROAD_ARRANGED_CAR", d)).toBe(0);
    expect(transferNeeded(null, "FLIGHT", d)).toBe(0);
  });

  it("warns when a leg leaves too soon after the one before", () => {
    const legs = [leg("ROAD_OWN_CAR", "06:00", "07:30"), leg("FLIGHT", "08:30", "10:00"), leg("ROAD_ARRANGED_CAR", "10:20", "11:00")];
    expect(transferChecks(legs, d)).toEqual([{ index: 1, have: 60, needed: 90 }]);
    expect(transferChecks([leg("ROAD_OWN_CAR", "06:00", "07:00"), leg("FLIGHT", "08:30", "10:00")], d)).toEqual([]);
  });
});

describe("a late leg carries on to the legs after it", () => {
  it("on time: expected times are the planned ones", () => {
    const out = legTimes([leg("TRAIN", "06:00", "10:00"), leg("ROAD_ARRANGED_CAR", "10:15", "11:00")], d);
    expect(out.map((x) => x.shift)).toEqual([0, 0]);
    expect(out[1].expectedArrive).toEqual(at("11:00"));
  });

  it("a train 40 minutes late moves the car that waits for it by 40", () => {
    const out = legTimes([leg("TRAIN", "06:00", "10:00", { delayMinutes: 40 }), leg("ROAD_ARRANGED_CAR", "10:15", "11:00")], d);
    expect(out[0]).toMatchObject({ shift: 40, carried: 0, expectedArrive: at("10:40") });
    expect(out[1]).toMatchObject({ shift: 40, carried: 40, expectedDepart: at("10:55"), expectedArrive: at("11:40") });
  });

  it("a long wait between legs takes up the delay", () => {
    const out = legTimes([leg("ROAD_OWN_CAR", "06:00", "07:00", { delayMinutes: 30 }), leg("FLIGHT", "10:00", "12:00")], d);
    expect(out[1].shift).toBe(0);
  });

  it("only what the wait cannot take is carried; the change time counts", () => {
    // Car arrives 07:00 + 60 late = 08:00; the flight needs 90 min before 08:30 → at most 07:00 arrival; it goes at 09:30.
    const out = legTimes([leg("ROAD_OWN_CAR", "06:00", "07:00", { delayMinutes: 60 }), leg("FLIGHT", "08:30", "10:00")], d);
    expect(out[1]).toMatchObject({ carried: 60, expectedDepart: at("09:30") });
  });

  it("the later leg's own delay counts when it is bigger", () => {
    const out = legTimes([leg("TRAIN", "06:00", "10:00", { delayMinutes: 10 }), leg("ROAD_ARRANGED_CAR", "10:15", "11:00", { delayMinutes: 25 })], d);
    expect(out[1].shift).toBe(25);
  });

  it("a leg said to have arrived uses that time, early or late", () => {
    const out = legTimes([leg("TRAIN", "06:00", "10:00", { delayMinutes: 40, arrivedAt: at("10:20") }), leg("ROAD_ARRANGED_CAR", "10:15", "11:00")], d);
    expect(out[0]).toMatchObject({ expectedArrive: at("10:20"), shift: 20 });
    expect(out[1].shift).toBe(20);
    const early = legTimes([leg("TRAIN", "06:00", "10:00", { arrivedAt: at("09:50") }), leg("ROAD_ARRANGED_CAR", "10:15", "11:00")], d);
    expect(early[0].shift).toBe(-10);
    expect(early[1].shift).toBe(0);
  });

  it("no legs: nothing", () => {
    expect(legTimes([], d)).toEqual([]);
  });
});

describe("travel defaults from System configuration", () => {
  it("uses the saved numbers within their limits, else the defaults", () => {
    expect(travelDefaults({})).toEqual(TRAVEL_DEFAULTS);
    expect(travelDefaults({ "travel.flightTransfer": "120", "travel.trainTransfer": "abc", "programme.defaultMinutes": "5", "escalation.minutes": "45" })).toMatchObject({ flightTransfer: 120, trainTransfer: 20, programmeMinutes: 60, escalateMinutes: 45 });
    expect(travelDefaults({ "travel.flightTransfer": "999" }).flightTransfer).toBe(90);
  });
});
