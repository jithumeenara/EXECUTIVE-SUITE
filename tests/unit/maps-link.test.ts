import { describe, expect, it } from "vitest";
import { consentTarget, coordsFromMapsText, coordsFromPlainText, inIndia, namedSpot, withPosition, isFollowableHost, parseMapsLink, placeIdFromMapsText, placeNameFromMapsText, placeQueryFromMapsText } from "@/lib/maps-link";

describe("Google Maps links", () => {
  it("accepts Google Maps and Google short links only", () => {
    expect(parseMapsLink("https://www.google.com/maps/place/Varkala/@8.7379,76.7163,15z")?.short).toBe(false);
    expect(parseMapsLink("https://maps.app.goo.gl/AbCdEf123")?.short).toBe(true);
    expect(parseMapsLink("maps.google.co.in/?q=8.7,76.7")?.short).toBe(false);
    expect(parseMapsLink("https://goo.gl/maps/xyz")?.short).toBe(true);
    expect(parseMapsLink("https://share.google/0aL9hHyr20XuRR96B")?.short).toBe(true);
    expect(parseMapsLink("https://share.google.evil.example/x")).toBeNull();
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
    expect(coordsFromMapsText(url)).toMatchObject({ lat: 8.7379, lng: 76.7163, approx: false });
  });

  it("reads query and search forms", () => {
    expect(coordsFromMapsText("https://www.google.com/maps/search/?api=1&query=8.8932,76.6141")).toMatchObject({ lat: 8.8932, lng: 76.6141, approx: false });
    expect(coordsFromMapsText("https://maps.google.com/?q=8.8932,76.6141&z=15")).toMatchObject({ lat: 8.8932, lng: 76.6141, approx: false });
    expect(coordsFromMapsText("https://www.google.com/maps/search/8.8932,+76.6141?entry=tts")).toMatchObject({ lat: 8.8932, lng: 76.6141, approx: false });
    expect(coordsFromMapsText("https://www.google.com/maps/@11.6,75.58,14z")).toMatchObject({ lat: 11.6, lng: 75.58, approx: true });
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

  it("finds a Place ID in the forms Google uses", () => {
    const id = "ChIJN1t_tDeuEmsRUsoyG83frY4";
    expect(placeIdFromMapsText(`https://www.google.com/maps/search/?api=1&query=Technopark&query_place_id=${id}`)).toBe(id);
    expect(placeIdFromMapsText(`https://www.google.com/maps/place/?q=place_id:${id}`)).toBe(id);
    expect(placeIdFromMapsText(`https://www.google.com/maps/place/?q=place_id%3A${id}`)).toBe(id);
    expect(placeIdFromMapsText("https://www.google.com/maps/@8.7,76.7,14z")).toBeNull();
    expect(placeIdFromMapsText("https://www.google.com/maps/search/?query_place_id=short")).toBeNull();
  });

  it("reads the place or address a link names, never bare numbers", () => {
    expect(placeQueryFromMapsText("https://www.google.com/search?q=map+of+Vizhinjam+Harbour+Rd,+Keralam+695521&kgmid=/g/1")).toBe("Vizhinjam Harbour Rd, Keralam 695521");
    expect(placeQueryFromMapsText("https://www.google.com/maps/place/Kollam+Beach/@8.87,76.59,17z")).toBe("Kollam Beach");
    expect(placeQueryFromMapsText("https://www.google.com/maps/search/Technopark+Trivandrum")).toBe("Technopark Trivandrum");
    expect(placeQueryFromMapsText("https://maps.google.com/?q=Varkala+Cliff")).toBe("Varkala Cliff");
    expect(placeQueryFromMapsText("https://maps.google.com/?q=8.7,76.7")).toBeNull();
    expect(placeQueryFromMapsText("https://www.google.com/search?q=map+of+\u202eevil")).not.toContain("\u202e");
    expect(placeQueryFromMapsText("not a link")).toBeNull();
  });

  it("reads plain coordinates as Google Maps shows them", () => {
    expect(coordsFromPlainText("8.7379, 76.7163")).toMatchObject({ lat: 8.7379, lng: 76.7163, kind: "query" });
    expect(coordsFromPlainText(`8°44'16.4"N 76°42'58.7"E`)).toMatchObject({ lat: expect.closeTo(8.73789, 4), lng: expect.closeTo(76.71631, 4) });
    expect(coordsFromPlainText(`76°42'58.7"E, 8°44'16.4"N`)).toMatchObject({ lat: expect.closeTo(8.73789, 4) });
    expect(coordsFromPlainText(`33°51'54.5"S 151°12'35.6"E`)).toMatchObject({ lat: expect.closeTo(-33.8651, 3) });
    for (const bad of ["8.7379", "near 8.7, 76.7", "91, 76", `8°74'16"N 76°42'58"E`, `8°44'16"N 9°42'58"N`, "1".repeat(100)]) expect(coordsFromPlainText(bad), bad).toBeNull();
  });

  it("keeps the typed name with the position the phone gave", () => {
    const at = withPosition("School ground", 8.7379, 76.7163);
    expect(at).toBe("School ground @ 8.737900, 76.716300");
    expect(namedSpot(at)).toMatchObject({ name: "School ground", spot: { lat: 8.7379, lng: 76.7163 } });
    // Again somewhere else, over a link, over a position, in an empty field.
    expect(withPosition(at, 9, 76)).toBe("School ground @ 9.000000, 76.000000");
    for (const x of ["https://maps.app.goo.gl/abc", "8.1, 76.1", "  "]) expect(withPosition(x, 9, 76), x).toBe("9.000000, 76.000000");
    expect(namedSpot(withPosition("x".repeat(400), 9, 76))?.name).toHaveLength(250);
    for (const bad of ["Hall @ Kollam", "Hall @ 95.1, 76.1", "https://www.google.com/maps/ @ 8.1, 76.1", "8.1, 76.1"]) expect(namedSpot(bad), bad).toBeNull();
  });

  it("says which kind of position a link holds", () => {
    expect(coordsFromMapsText("https://www.google.com/maps/place/X/@8.1,76.1,15z/data=!3d8.2!4d76.2")?.kind).toBe("pin");
    expect(coordsFromMapsText("https://maps.google.com/?q=8.2,76.2")?.kind).toBe("query");
    expect(coordsFromMapsText("https://maps.google.com/?ll=8.2,76.2")).toMatchObject({ kind: "centre", approx: true });
  });

  it("reads a consent page's link only from Google's consent host", () => {
    const target = encodeURIComponent("https://www.google.com/maps?q=8.1,76.1");
    expect(consentTarget(new URL(`https://consent.google.com/m?continue=${target}`))?.hostname).toBe("www.google.com");
    expect(consentTarget(new URL(`https://consent.evil.example/m?continue=${target}`))).toBeNull();
    expect(consentTarget(new URL(`https://consent.google.com/m?continue=${encodeURIComponent("https://evil.example/maps")}`))).toBeNull();
    expect(consentTarget(new URL(`http://consent.google.com/m?continue=${target}`))).toBeNull();
  });
});

describe("the right one of several positions in a link", () => {
  it("takes the place's own pin, not another point listed before it", () => {
    expect(coordsFromMapsText("https://www.google.com/maps/place/B/@8.9,76.6,15z/data=!4m9!1m2!3d8.1!4d76.1!3m5!1s0x1:0x2!8m2!3d8.7379!4d76.7163")).toMatchObject({ lat: 8.7379, lng: 76.7163, kind: "pin" });
  });

  it("reads a point with a label, and degrees in the address, instead of the map centre", () => {
    expect(coordsFromMapsText("https://maps.google.com/?q=8.7379,76.7163(Town+Hall)")).toMatchObject({ lat: 8.7379, lng: 76.7163, approx: false });
    expect(coordsFromMapsText("https://www.google.com/maps/place/8%C2%B044'16.4%22N+76%C2%B042'58.7%22E/@8.75,76.75,14z")).toMatchObject({ lat: expect.closeTo(8.73789, 4), lng: expect.closeTo(76.71631, 4), approx: false });
  });

  it("reads the destination of a directions link, only when every stop has a position", () => {
    const stop = (lng: number, lat: number) => `!1m5!1m1!1s0x1:0x2!2m2!1d${lng}!2d${lat}`;
    expect(coordsFromMapsText(`https://www.google.com/maps/dir/A/B/@8.9,76.6,12z/data=!4m14!4m13${stop(76.1, 8.1)}${stop(76.7163, 8.7379)}!3e0`)).toMatchObject({ lat: 8.7379, lng: 76.7163, approx: false });
    expect(coordsFromMapsText(`https://www.google.com/maps/dir//B/@8.9,76.6,12z/data=!4m9!4m8!1m0${stop(76.7163, 8.7379)}`)).toMatchObject({ lat: 8.7379, lng: 76.7163 });
    // The destination has no position here: the start must not be taken for it.
    expect(coordsFromMapsText(`https://www.google.com/maps/dir/A/B/@8.9,76.6,12z/data=!4m9!4m8${stop(76.1, 8.1)}!1m0`)).toBeNull();
  });
});
