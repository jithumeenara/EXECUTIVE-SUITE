import { describe, expect, it } from "vitest";
import { analyseDay, gapKey, type PlanProgramme } from "@/lib/conflicts";
import { averageSpeedKmh, estimateTravel, haversineKm } from "@/lib/travel-estimate";

// Venue coordinates (approximate, public map positions).
const varkala = { latitude: 8.7379, longitude: 76.7163 };
const kollam = { latitude: 8.8932, longitude: 76.6141 };
const kozhikode = { latitude: 11.2588, longitude: 75.7804 };

describe("estimateTravel", () => {
  it("uses distance when nothing else is known, rounded up to 5 minutes", () => {
    const e = estimateTravel({ from: varkala, to: kollam })!;
    expect(e.source).toBe("distance");
    expect(haversineKm(varkala, kollam)).toBeGreaterThan(19);
    expect(haversineKm(varkala, kollam)).toBeLessThan(22);
    expect(e.roadKm).toBe(29);
    expect(e.minutes).toBe(45); // 29 km at 40 km/h = 44 min → 45
    expect(e.detail).toBe("about 29 km by road at 40 km/h");
  });
  it("flags a long trip as long (Kollam → Kozhikode is a 7+ hour drive)", () => {
    const e = estimateTravel({ from: kollam, to: kozhikode })!;
    expect(e.minutes).toBeGreaterThanOrEqual(7 * 60);
  });
  it("prefers real trip times, then earlier plans", () => {
    expect(estimateTravel({ from: varkala, to: kollam, actualMinutes: [70, 50, 62], plannedMinutes: [40] })).toMatchObject({ source: "history", minutes: 65, detail: "median of 3 earlier trips" });
    expect(estimateTravel({ from: null, to: null, plannedMinutes: [55] })).toMatchObject({ source: "plan", minutes: 55 });
    expect(estimateTravel({ from: null, to: kollam })).toBeNull();
  });
  it("never estimates less than 10 minutes between two venues", () => {
    expect(estimateTravel({ from: kollam, to: { latitude: 8.8935, longitude: 76.6145 } })!.minutes).toBe(10);
  });
});

describe("averageSpeedKmh", () => {
  const t = (h: number, m: number) => new Date(Date.UTC(2026, 11, 10, h, m));
  it("divides distance by the time between the taps", () => {
    expect(averageSpeedKmh(120, t(4, 0), t(5, 30))).toBe(80);
    expect(averageSpeedKmh(30, t(4, 0), t(4, 45))).toBe(40);
  });
  it("gives no number when it would be meaningless", () => {
    expect(averageSpeedKmh(null, t(4, 0), t(5, 0))).toBeNull();
    expect(averageSpeedKmh(50, null, t(5, 0))).toBeNull();
    expect(averageSpeedKmh(50, t(4, 0), t(4, 1))).toBeNull(); // taps a minute apart
    expect(averageSpeedKmh(50, t(5, 0), t(4, 0))).toBeNull(); // arrival before departure
  });
});

describe("analyseDay with estimates", () => {
  // 09:00–11:00 Varkala, then 12:00 programme in Kollam, no travel planned (times in IST = UTC+5:30).
  const ist = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 28, h - 5, m - 30));
  const a: PlanProgramme = { id: "a", title: "Varkala meeting", start: ist(9), officialEnd: ist(11), expectedEnd: null, venueId: "v1", venueName: "Varkala", status: "PLANNED" };
  const b: PlanProgramme = { id: "b", title: "Kollam inauguration", start: ist(12), officialEnd: ist(13), expectedEnd: null, venueId: "v2", venueName: "Kollam", status: "PLANNED" };

  it("says when to leave even before travel is planned", () => {
    const e = estimateTravel({ from: varkala, to: kollam })!;
    const r = analyseDay([a, b], [], 15, { [gapKey("a", "b")]: e });
    expect(r.gaps[0].estimate?.source).toBe("distance");
    expect(r.gaps[0].travelMinutes).toBe(45);
    expect(r.issues).toHaveLength(1);
    expect(r.issues[0].kind).toBe("NO_TRAVEL_PLAN");
    expect(r.issues[0].message).toContain("about 45 min (estimate: about 29 km by road at 40 km/h)");
    expect(r.issues[0].suggestion).toBe("Leave “Varkala meeting” by 11:00. Plan the travel to confirm.");
  });
  it("reports an impossible trip as a conflict, marked as an estimate", () => {
    const far = estimateTravel({ from: kollam, to: kozhikode })!;
    const r = analyseDay([a, b], [], 15, { [gapKey("a", "b")]: far });
    expect(r.criticalCount).toBe(1);
    expect(r.issues[0].kind).toBe("IMPOSSIBLE_TRAVEL");
    expect(r.issues[0].message).toMatch(/needs about \d+ h.*\(estimate: about \d+ km by road/);
    expect(r.gaps[0].status).toBe("conflict");
  });
  it("is unchanged without estimates", () => {
    const r = analyseDay([a, b], [], 15);
    expect(r.issues[0].kind).toBe("NO_TRAVEL_PLAN");
    expect(r.gaps[0].estimate).toBeNull();
    expect(r.gaps[0].latestDeparture).toBeNull();
  });
});
