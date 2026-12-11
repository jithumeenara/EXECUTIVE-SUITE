import { describe, expect, it } from "vitest";
import { coordsFromMapsText, inIndia, isFollowableHost, parseMapsLink, placeNameFromMapsText } from "@/lib/maps-link";

describe("Google Maps links", () => {
  it("accepts Google Maps and Google short links only", () => {
    expect(parseMapsLink("https://www.google.com/maps/place/Varkala/@8.7379,76.7163,15z")?.short).toBe(false);
    expect(parseMapsLink("https://maps.app.goo.gl/AbCdEf123")?.short).toBe(true);
    expect(parseMapsLink("maps.google.co.in/?q=8.7,76.7")?.short).toBe(false);
    expect(parseMapsLink("https://goo.gl/maps/xyz")?.short).toBe(true);
    // Not maps, other sites, look-alikes, credentials or ports.
    expect(parseMapsLink("https://goo.gl/abc")).toBeNull();
    expect(parseMapsLink("https://www.google.com/search?q=x")).toBeNull();
    expect(parseMapsLink("https://evil.example/maps/@8.7,76.7")).toBeNull();
    expect(parseMapsLink("https://www.google.com.evil.example/maps")).toBeNull();
    expect(parseMapsLink("https://user:pw@www.google.com/maps")).toBeNull();
    expect(parseMapsLink("https://www.google.com:8443/maps")).toBeNull();
    expect(parseMapsLink("javascript:alert(1)")).toBeNull();
    expect(parseMapsLink("")).toBeNull();
    expect(isFollowableHost("www.google.com")).toBe(true);
    expect(isFollowableHost("169.254.169.254")).toBe(false);
    expect(isFollowableHost("localhost")).toBe(false);
  });

  it("reads the dropped pin before the map centre", () => {
    const url = "https://www.google.com/maps/place/Varkala+Municipal+Hall/@8.7300,76.7000,17z/data=!3m1!4b1!4m6!3m5!1s0x0:0x0!8m2!3d8.7379!4d76.7163";
    expect(coordsFromMapsText(url)).toEqual({ lat: 8.7379, lng: 76.7163, approx: false });
  });

  it("reads query and search forms", () => {
    expect(coordsFromMapsText("https://www.google.com/maps/search/?api=1&query=8.8932,76.6141")).toMatchObject({ lat: 8.8932, lng: 76.6141, approx: false });
    expect(coordsFromMapsText("https://maps.google.com/?q=8.8932,76.6141&z=15")).toMatchObject({ lat: 8.8932, lng: 76.6141, approx: false });
    expect(coordsFromMapsText("https://www.google.com/maps/search/8.8932,+76.6141?entry=tts")).toMatchObject({ lat: 8.8932, lng: 76.6141, approx: false });
    expect(coordsFromMapsText("https://www.google.com/maps/@11.6,75.58,14z")).toEqual({ lat: 11.6, lng: 75.58, approx: true });
    expect(coordsFromMapsText("https://www.google.com/maps/dir/?api=1&destination=8.9,76.6")).toMatchObject({ lat: 8.9, lng: 76.6 });
    // A directions link never gives its start (or the map view) as the place.
    expect(coordsFromMapsText("https://www.google.com/maps/dir/8.7,76.7/Vadakara/@9.5,76.1,8z")).toBeNull();
    expect(coordsFromMapsText("https://www.google.com/maps/place/-8.5,-76.25")).toMatchObject({ lat: -8.5, lng: -76.25 });
  });

  it("finds nothing in a place-name-only link, and refuses impossible numbers", () => {
    expect(coordsFromMapsText("https://www.google.com/maps/place/Vadakara+Town+Hall")).toBeNull();
    expect(coordsFromMapsText("https://www.google.com/maps/@95.0,76.7,14z")).toBeNull();
    expect(coordsFromMapsText("https://www.google.com/maps/@0,0,3z")).toBeNull();
  });

  it("takes the place name for an empty venue name", () => {
    expect(placeNameFromMapsText("https://www.google.com/maps/place/Vadakara+Town+Hall/@11.6,75.58,17z")).toBe("Vadakara Town Hall");
    expect(placeNameFromMapsText("https://www.google.com/maps/place/8.89,76.61/@8.89,76.61,17z")).toBeNull();
    expect(placeNameFromMapsText("https://www.google.com/maps/@8.89,76.61,17z")).toBeNull();
    expect(placeNameFromMapsText(`https://www.google.com/maps/place/8%C2%B044'16.4%22N+76%C2%B042'58.7%22E/@8.7,76.7,17z`)).toBeNull();
    expect(placeNameFromMapsText("https://www.google.com/maps/place/QPM8%2BXH+Varkala,+Kerala/@8.7,76.7,17z")).toBeNull();
    expect(placeNameFromMapsText("https://www.google.com/maps/place/Town%E2%80%AEHall%07/@8.7,76.7,17z")).toBe("TownHall");
  });

  it("checks the point is in India", () => {
    expect(inIndia({ lat: 8.7379, lng: 76.7163 })).toBe(true);
    expect(inIndia({ lat: 51.5, lng: -0.12 })).toBe(false);
  });
});
