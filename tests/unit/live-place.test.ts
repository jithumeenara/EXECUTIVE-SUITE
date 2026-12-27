import { describe, expect, it } from "vitest";
import { liveEnds, packPlace, placeUrl, readPlace } from "@/lib/live-place";

describe("live location", () => {
  // 9:30 PM in India.
  const night = new Date("2027-01-22T16:00:00Z");
  it("ends with the sharing", () => expect(liveEnds(night, 3600).toISOString()).toBe("2027-01-22T17:00:00.000Z"));
  // The owner, 27 Dec 2026: until the journey is over, also past midnight.
  it("goes on past midnight, but never for more than a day, also when shared without an end", () => {
    expect(liveEnds(night, 28_800).toISOString()).toBe("2027-01-23T00:00:00.000Z");
    expect(liveEnds(night, 0x7fffffff).toISOString()).toBe("2027-01-23T16:00:00.000Z");
  });
  it("reads back only what it wrote", () => {
    expect(readPlace(packPlace({ lat: 8.5, lng: 76.95 }))).toEqual({ lat: 8.5, lng: 76.95 });
    expect(readPlace(packPlace({ lat: -8.123456, lng: -176.9 }))).toEqual({ lat: -8.123456, lng: -176.9 });
    for (const bad of [null, "", "8.5,76.9", "99.000000,76.000000", "8.500000,76.950000&q=x"]) expect(readPlace(bad)).toBeNull();
  });
  it("opens Google Maps and nothing else", () => expect(placeUrl({ lat: 8.5, lng: 76.95 })).toBe("https://www.google.com/maps/search/?api=1&query=8.5,76.95"));
});
