import { describe, expect, it } from "vitest";
import { LATE_AFTER_MIN, delayMinutes, groupDurations, median, summariseProgrammes, summariseTrips, type TripInput } from "@/lib/delay-stats";

const t = (hhmm: string) => new Date(`2026-12-10T${hhmm}:00Z`);

describe("median", () => {
  it("is null for nothing", () => expect(median([])).toBeNull());
  it("takes the middle of an odd list", () => expect(median([9, 1, 5])).toBe(5));
  it("averages the two middle ones of an even list", () => expect(median([4, 1, 2, 10])).toBe(3));
  it("ignores values that are not numbers", () => expect(median([1, Number.NaN, 3])).toBe(2));
});

describe("delayMinutes", () => {
  it("is null when nothing was recorded", () => expect(delayMinutes(t("09:00"), null)).toBeNull());
  it("counts whole minutes after the plan", () => expect(delayMinutes(t("09:00"), t("09:25"))).toBe(25));
  it("is negative when early", () => expect(delayMinutes(t("09:00"), t("08:50"))).toBe(-10));
});

const trip = (o: Partial<TripInput>): TripInput => ({
  mode: "ROAD_OWN_CAR",
  drivers: [],
  km: 0,
  travelMinutes: 60,
  plannedDeparture: t("09:00"),
  plannedArrival: t("10:00"),
  actualDeparture: null,
  actualArrival: null,
  ...o,
});

describe("summariseTrips", () => {
  it("handles no trips", () => {
    const s = summariseTrips([]);
    expect(s.total.trips).toBe(0);
    expect(s.total.departure.avgLate).toBeNull();
    expect(s.byMode).toEqual([]);
    expect(s.byDriver).toEqual([]);
  });

  it("late means more than the limit after plan, exactly the limit is on time", () => {
    expect(LATE_AFTER_MIN).toBe(10);
    const s = summariseTrips([
      trip({ actualDeparture: t("09:10") }),
      trip({ actualDeparture: t("09:11") }),
      trip({ actualDeparture: t("08:55") }),
      trip({}),
    ]);
    expect(s.total.departure).toMatchObject({ onTime: 2, late: 1, notMarked: 1, longest: 11, avgLate: 11 });
  });

  it("counts trips, km and travel time, and arrivals on their own", () => {
    const s = summariseTrips([
      trip({ km: 40.4, travelMinutes: 70, actualDeparture: t("09:00"), actualArrival: t("10:30") }),
      trip({ km: 10, travelMinutes: 20, actualArrival: t("10:20") }),
    ]);
    expect(s.total.trips).toBe(2);
    expect(s.total.km).toBeCloseTo(50.4);
    expect(s.total.travelMinutes).toBe(90);
    expect(s.total.arrival).toMatchObject({ onTime: 0, late: 2, notMarked: 0, longest: 30, avgLate: 25 });
    expect(s.total.departure).toMatchObject({ onTime: 1, late: 0, notMarked: 1, avgLate: null });
  });

  it("groups by mode and by driver (a trip counts once for each driver)", () => {
    const s = summariseTrips([
      trip({ mode: "TRAIN", drivers: [] }),
      trip({ drivers: ["Anil", "Biju"], actualDeparture: t("09:30") }),
      trip({ drivers: ["Anil", "Anil"] }),
    ]);
    expect(s.byMode.map((m) => [m.key, m.stats.trips])).toEqual([["ROAD_OWN_CAR", 2], ["TRAIN", 1]]);
    expect(s.byDriver.map((d) => [d.key, d.stats.trips])).toEqual([["Anil", 2], ["Biju", 1]]);
    expect(s.byDriver[0].stats.departure.late).toBe(1);
  });
});

const ev = (toStatus: string, at: string, minutes: number | null = null) => ({ toStatus, createdAt: t(at), minutes });

describe("summariseProgrammes", () => {
  it("handles nothing", () => {
    expect(summariseProgrammes([])).toEqual({ total: 0, started: 0, lateStarts: 0, ranOver: 0, ranOverMinutes: 0, longestOver: 0, lateRows: [] });
  });

  it("uses the first ONGOING mark and the limit of 10 minutes", () => {
    const s = summariseProgrammes([
      { id: "a", title: "A", officialStart: t("09:00"), events: [ev("ONGOING", "09:10"), ev("ONGOING", "11:00")] },
      { id: "b", title: "B", officialStart: t("09:00"), events: [ev("ONGOING", "09:20"), ev("COMPLETED", "10:00")] },
      { id: "c", title: "C", officialStart: t("09:00"), events: [ev("CONFIRMED", "08:00")] },
    ]);
    expect(s.total).toBe(3);
    expect(s.started).toBe(2);
    expect(s.lateStarts).toBe(1);
    expect(s.lateRows).toEqual([{ id: "b", title: "B", minutes: 20 }]);
  });

  it("adds the minutes of every extension", () => {
    const s = summariseProgrammes([
      { id: "a", title: "A", officialStart: t("09:00"), events: [ev("ONGOING", "09:00", null), ev("ONGOING", "10:00", 15), ev("ONGOING", "10:20", 30)] },
      { id: "b", title: "B", officialStart: t("09:00"), events: [ev("ONGOING", "10:00", 15)] },
      { id: "c", title: "C", officialStart: t("09:00"), events: [] },
    ]);
    expect(s.ranOver).toBe(2);
    expect(s.ranOverMinutes).toBe(60);
    expect(s.longestOver).toBe(45);
  });
});

describe("groupDurations", () => {
  it("is empty for nothing", () => expect(groupDurations([])).toEqual([]));
  it("gives count, median and longest minutes per key, never negative", () => {
    const rows = groupDurations([
      { key: "x", from: t("09:00"), to: t("09:02") },
      { key: "x", from: t("09:00"), to: t("09:10") },
      { key: "x", from: t("09:00"), to: t("09:30") },
      { key: "y", from: t("09:00"), to: t("08:59") },
    ]);
    expect(rows).toEqual([
      { key: "x", count: 3, median: 10, longest: 30 },
      { key: "y", count: 1, median: 0, longest: 0 },
    ]);
  });
});
