import { beforeEach, describe, expect, it, vi } from "vitest";
import { keptLink } from "@/lib/maps-link";

vi.mock("server-only", () => ({}));
const look = vi.fn();
vi.mock("@/server/maps-link", () => ({ allowLookup: () => true, coordinatesFromMapsLink: look }));
const { readNamedPlace } = await import("@/server/places");

const SHORT = "https://share.google/AbC123";
const FULL = "https://www.google.com/maps/place/Harbour/data=!3d8.93!4d76.54";
const found = { ok: true, latitude: 8.93, longitude: 76.54, confidence: "high", resolvedUrl: FULL, placeId: null, name: "Harbour", address: null };

describe("the link of a place never leads away from Google Maps", () => {
  beforeEach(() => look.mockReset());

  it("a redirect address on Google's map host is no map link", () => {
    for (const bad of ["https://maps.google.com/url?q=https://evil.example", "https://maps.google.co.in/amp/s/evil.example"]) expect(keptLink(bad), bad).toBeNull();
    for (const ok of ["https://maps.google.com/?q=8.9,76.5", "https://maps.google.com/maps?q=8.9,76.5", "https://maps.google.com/place/x"]) expect(keptLink(ok), ok).toBe(ok);
  });

  it("a short link that ends on another site is refused, from the office too", async () => {
    look.mockResolvedValue({ ok: false, code: "UNSUPPORTED_DOMAIN" });
    for (const outside of [false, true]) expect(await readNamedPlace("Harbour", SHORT, "u", { outside })).toMatchObject({ ok: false, say: "linkInvalid" });
  });

  it("an organiser's short link is kept only as the map address it was seen to open", async () => {
    look.mockResolvedValue(found);
    expect(await readNamedPlace("Past the bridge", SHORT, "o", { outside: true })).toMatchObject({ ok: true, found: { name: "Past the bridge", link: FULL, latitude: 8.93 } });
    // Not looked at, or not reached just now: the name stays, the link does not.
    expect(await readNamedPlace("Past the bridge", SHORT, "o", { outside: true, look: false })).toMatchObject({ ok: true, found: { name: "Past the bridge", link: null } });
    look.mockResolvedValue({ ok: false, code: "NETWORK_ERROR" });
    expect(await readNamedPlace("Past the bridge", SHORT, "o", { outside: true })).toMatchObject({ ok: true, found: { link: null } });
    // The office's own is kept as pasted, and so is a full link from anybody.
    expect(await readNamedPlace("Past the bridge", SHORT, "u")).toMatchObject({ ok: true, found: { link: SHORT } });
    expect(await readNamedPlace("Past the bridge", FULL, "o", { outside: true, look: false })).toMatchObject({ ok: true, found: { link: FULL } });
  });
});
