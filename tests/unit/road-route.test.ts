import { describe, expect, it } from "vitest";
import { needsAsking, pairKey, pointKey, readRoute, routePair, routeRequest, ROUTE_KEEP_DAYS, ROUTE_RETRY_DAYS } from "@/lib/road-route";
import { estimateTravel } from "@/lib/travel-estimate";

const kollam = { latitude: 8.8932, longitude: 76.6141 };
const sas = { latitude: 9.0408, longitude: 76.634 };
const day = 86_400_000;

describe("road pairs", () => {
  it("keys a point with 5 decimals", () => {
    expect(pointKey({ latitude: 8.893212345, longitude: 76.6 })).toBe("8.89321,76.60000");
  });
  it("is the same pair both ways, and none for one point", () => {
    expect(routePair(kollam, sas)).toEqual(routePair(sas, kollam));
    expect(pairKey(routePair(kollam, sas)!)).toBe("8.89320,76.61410|9.04080,76.63400");
    expect(routePair(kollam, { ...kollam })).toBeNull();
  });
});

describe("needsAsking", () => {
  const now = new Date("2026-12-25T10:00:00Z");
  it("asks for a pair never asked", () => expect(needsAsking(null, now)).toBe(true));
  it("keeps an answer for months, then asks again", () => {
    expect(needsAsking({ km: 20, minutes: 40, fetchedAt: new Date(now.getTime() - 10 * day) }, now)).toBe(false);
    expect(needsAsking({ km: 20, minutes: 40, fetchedAt: new Date(now.getTime() - (ROUTE_KEEP_DAYS + 1) * day) }, now)).toBe(true);
  });
  it("tries a pair without a road again only after a while", () => {
    expect(needsAsking({ km: null, minutes: null, fetchedAt: new Date(now.getTime() - 3_600_000) }, now)).toBe(false);
    expect(needsAsking({ km: null, minutes: null, fetchedAt: new Date(now.getTime() - (ROUTE_RETRY_DAYS * day + 1)) }, now)).toBe(true);
  });
});

describe("readRoute", () => {
  it("reads km and minutes (up to the next five)", () => {
    expect(readRoute({ routes: [{ distanceMeters: 54321, duration: "5025s" }] })).toEqual({ km: 54.3, minutes: 85 });
  });
  it("is null for no road, junk or impossible numbers", () => {
    expect(readRoute({})).toBeNull();
    expect(readRoute(null)).toBeNull();
    expect(readRoute({ routes: [{ distanceMeters: "x", duration: "60s" }] })).toBeNull();
    expect(readRoute({ routes: [{ distanceMeters: 1000, duration: "soon" }] })).toBeNull();
    expect(readRoute({ routes: [{ distanceMeters: 9_000_000, duration: "60s" }] })).toBeNull();
  });
  it("asks for driving without traffic (the Essentials price)", () => {
    expect(routeRequest(kollam, sas)).toMatchObject({ travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE", regionCode: "IN" });
  });
});

describe("estimateTravel with Google", () => {
  it("Google wins over the straight line", () => {
    expect(estimateTravel({ from: kollam, to: sas, road: { km: 22.4, minutes: 45 } })).toMatchObject({ source: "google", minutes: 45, roadKm: 22 });
  });
  it("the office's own figures still win over Google", () => {
    expect(estimateTravel({ from: kollam, to: sas, own: { distanceKm: null, minutes: 60 }, road: { km: 22.4, minutes: 45 } })).toMatchObject({ source: "own", minutes: 60 });
  });
  it("without Google, the straight line as before", () => {
    expect(estimateTravel({ from: kollam, to: sas })).toMatchObject({ source: "distance" });
  });
});

describe("free use only", () => {
  it("the month stops below Google's free amount, and the days fit inside it", async () => {
    const { FREE_A_DAY, FREE_A_MONTH, MAPS_CALLS, dayLimit, monthLimit } = await import("@/lib/google-maps");
    for (const call of MAPS_CALLS) {
      expect(monthLimit(call)).toBeLessThan(FREE_A_MONTH[call]);
      expect(dayLimit(call, "99999")).toBe(FREE_A_DAY[call]);
      expect(FREE_A_DAY[call] * 32).toBeLessThan(FREE_A_MONTH[call]);
    }
  });
});
