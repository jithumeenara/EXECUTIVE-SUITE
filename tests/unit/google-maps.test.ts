import { describe, expect, it } from "vitest";
import { FREE_A_DAY, FREE_A_MONTH, MAPS_CALLS, PLACE_ID, dayLimit, placeMapUrl, roadMapUrl, routeMinutes } from "@/lib/google-maps";

describe("Google Maps stays free", () => {
  it("a month with every day used up is below Google's free amount, for each kind of call", () => {
    for (const call of MAPS_CALLS) expect(FREE_A_DAY[call] * 32, call).toBeLessThan(FREE_A_MONTH[call]);
  });
  it("the office can lower a day's amount, never raise it; a wrong setting does not open it", () => {
    expect(dayLimit("route", null)).toBe(300);
    expect(dayLimit("search", null)).toBe(150);
    expect(dayLimit("route", "40")).toBe(40);
    expect(dayLimit("route", "0")).toBe(0);
    for (const wrong of ["9999", "", "-5", "1e9", "lots", "99999", "3.5"]) expect(dayLimit("route", wrong), wrong).toBe(300);
  });
});

describe("maps on a page", () => {
  it("shows the point, else the name and address; nothing without a key or a place", () => {
    const u = new URL(placeMapUrl("map-key", { latitude: 8.5, longitude: 76.9, name: "Hall" })!);
    expect([u.origin + u.pathname, u.searchParams.get("q"), u.searchParams.get("key")]).toEqual(["https://www.google.com/maps/embed/v1/place", "8.5,76.9", "map-key"]);
    expect(new URL(placeMapUrl("k", { latitude: null, longitude: null, name: "Hall", address: "Vadakara" })!).searchParams.get("q")).toBe("Hall, Vadakara");
    expect(placeMapUrl(null, { latitude: 8.5, longitude: 76.9 })).toBeNull();
    expect(placeMapUrl("k", null)).toBeNull();
    expect(placeMapUrl("k", { latitude: null, longitude: null })).toBeNull();
  });
  it("text from a place cannot change the address of the map", () => {
    const u = new URL(roadMapUrl("k", "A&key=other#x", "https://evil.example/?q=1")!);
    expect(u.host).toBe("www.google.com");
    expect([u.searchParams.getAll("key"), u.searchParams.get("origin"), u.searchParams.get("destination"), u.hash]).toEqual([["k"], "A&key=other#x", "https://evil.example/?q=1", ""]);
    expect(roadMapUrl("k", " ", "B")).toBeNull();
  });
});

it("Google's seconds become minutes, up to the next five", () => {
  expect(["5025s", "300s", "301s", "1.5s", "0s"].map(routeMinutes)).toEqual([85, 5, 10, 5, 5]);
  for (const wrong of [null, undefined, 12, "", "12", "-5s", "12m", "99999999s"]) expect(routeMinutes(wrong)).toBeNull();
});

it("only a plain place ID is sent to Google", () => {
  expect(PLACE_ID.test("ChIJN1t_tDeuEmsRUsoyG83frY4")).toBe(true);
  for (const wrong of ["", "short", "ChIJ/../../secret", "ChIJabcdefgh?x=1", "a".repeat(301)]) expect(PLACE_ID.test(wrong), wrong).toBe(false);
});
