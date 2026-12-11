import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const { allowLookup, coordinatesFromMapsLink } = await import("@/server/maps-link");

const redirect = (location: string) => new Response(null, { status: 302, headers: { location } });
afterEach(() => vi.unstubAllGlobals());

function stubFetch(...replies: Response[]) {
  const calls: string[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      calls.push(String(url));
      return replies.shift() ?? new Response("", { status: 404 });
    }),
  );
  return calls;
}

describe("following a Google Maps short link", () => {
  it("a full link is read without any request", async () => {
    const calls = stubFetch();
    const r = await coordinatesFromMapsLink("https://www.google.com/maps/place/Kollam+Beach/@8.87,76.59,17z/data=!3d8.8711!4d76.5915");
    expect(r).toMatchObject({ ok: true, position: { lat: 8.8711, lng: 76.5915, approx: false }, name: "Kollam Beach" });
    expect(calls).toEqual([]);
  });

  it("follows the short link to the full link (over https)", async () => {
    const calls = stubFetch(redirect("https://www.google.com/maps/place/Vadakara+Town+Hall/data=!3d11.6084!4d75.5917"));
    const r = await coordinatesFromMapsLink("http://maps.app.goo.gl/AbC123");
    expect(r).toMatchObject({ ok: true, position: { lat: 11.6084, lng: 75.5917 }, name: "Vadakara Town Hall", outsideIndia: false });
    expect(calls).toEqual(["https://maps.app.goo.gl/AbC123"]);
  });

  it("reads the position from a consent page's address without opening it", async () => {
    const target = encodeURIComponent("https://www.google.com/maps/search/?api=1&query=8.89,76.61");
    const calls = stubFetch(redirect(`https://consent.google.com/m?continue=${target}`));
    const r = await coordinatesFromMapsLink("https://maps.app.goo.gl/x");
    expect(r).toMatchObject({ ok: true, position: { lat: 8.89, lng: 76.61 } });
    expect(calls).toHaveLength(1);
  });

  it("never follows a redirect to another host, port or scheme", async () => {
    for (const location of ["http://169.254.169.254/latest/meta-data", "https://www.google.com:8443/maps", "https://evil.example/maps", "file:///etc/passwd", "https://user@www.google.com/maps"]) {
      const calls = stubFetch(redirect(location));
      const r = await coordinatesFromMapsLink("https://maps.app.goo.gl/x");
      expect(r.ok).toBe(false);
      expect(calls).toHaveLength(1);
    }
  });

  it("stops after a few hops and when the network fails", async () => {
    const calls = stubFetch(...Array.from({ length: 10 }, () => redirect("https://maps.app.goo.gl/loop")));
    expect((await coordinatesFromMapsLink("https://maps.app.goo.gl/loop")).ok).toBe(false);
    expect(calls.length).toBeLessThanOrEqual(5);
    vi.stubGlobal("fetch", vi.fn(async () => Promise.reject(new Error("offline"))));
    expect(await coordinatesFromMapsLink("https://maps.app.goo.gl/x")).toMatchObject({ ok: false, error: expect.stringContaining("Could not open") });
  });

  it("marks a map-centre-only link as approximate, and limits look-ups per person", async () => {
    stubFetch();
    expect(await coordinatesFromMapsLink("https://www.google.com/maps/@8.7,76.7,14z")).toMatchObject({ ok: true, position: { approx: true } });
    const t = 1_000_000;
    for (let i = 0; i < 10; i++) expect(allowLookup("u1", t + i)).toBe(true);
    expect(allowLookup("u1", t + 11)).toBe(false);
    expect(allowLookup("u2", t + 11)).toBe(true);
    expect(allowLookup("u1", t + 61_000)).toBe(true);
  });
});
