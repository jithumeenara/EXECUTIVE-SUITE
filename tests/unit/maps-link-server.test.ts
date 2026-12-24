import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// No database in unit tests: the key comes from the test, or there is none.
vi.mock("@/server/system-settings", () => ({ getSecret: async () => null, getSetting: async () => null }));
vi.mock("@/lib/db", () => ({ prisma: {} }));
const { allowLookup, coordinatesFromMapsLink, guardedHttp, isBlockedAddress } = await import("@/server/maps-link");
type HttpClient = import("@/server/maps-link").HttpClient;
type Req = Parameters<HttpClient>[0];
type Reply = Awaited<ReturnType<HttpClient>>;

const redirect = (location: string, status = 302): Reply => ({ status, location, body: null });
const page = (body: string, status = 200): Reply => ({ status, location: null, body });

/** A fake network: answers in order and records every request (nothing leaves the machine). */
function fakeHttp(...replies: (Reply | Error)[]) {
  const calls: Req[] = [];
  const http: HttpClient = async (req) => {
    calls.push(req);
    const next = replies.shift();
    if (next instanceof Error) throw next;
    return next ?? { status: 404, location: null, body: "" };
  };
  return { http, calls, urls: () => calls.map((c) => c.url.href) };
}

const noKey = { apiKey: null } as const;
/** A key, and an office allowance that is never used up (unless a test says so). */
const withKey = (key = "test-key") => ({ apiKey: key, claim: async () => ({ ok: true, limit: 100 }) });

describe("full Google Maps links (no request at all)", () => {
  it("reads the dropped pin (!3d…!4d…) before the map centre", async () => {
    const net = fakeHttp();
    const r = await coordinatesFromMapsLink("https://www.google.com/maps/place/Kollam+Beach/@8.87,76.59,17z/data=!3d8.8711!4d76.5915", { http: net.http, ...noKey });
    expect(r).toMatchObject({ ok: true, latitude: 8.8711, longitude: 76.5915, source: "place_pin", confidence: "high", name: "Kollam Beach" });
    expect(net.calls).toEqual([]);
  });

  it("reads ?q=, ?query= and /maps/search/lat,lng", async () => {
    for (const link of [
      "https://maps.google.com/?q=8.7379,76.7163",
      "https://www.google.com/maps/search/?api=1&query=8.7379%2C76.7163",
      "https://www.google.com/maps/search/8.7379,+76.7163",
      "https://www.google.com/maps/place/8.7379,76.7163",
    ]) {
      const r = await coordinatesFromMapsLink(link, { http: fakeHttp().http, ...noKey });
      expect(r, link).toMatchObject({ ok: true, latitude: 8.7379, longitude: 76.7163, source: "query", confidence: "high" });
    }
  });

  it("marks a map-centre-only link (@lat,lng) as approximate", async () => {
    const r = await coordinatesFromMapsLink("https://www.google.com/maps/@8.7,76.7,14z", { http: fakeHttp().http, ...noKey });
    expect(r).toMatchObject({ ok: true, latitude: 8.7, longitude: 76.7, source: "map_centre", confidence: "low" });
  });

  it("refuses impossible numbers", async () => {
    const r = await coordinatesFromMapsLink("https://maps.google.com/?q=95.1,200.2", { http: fakeHttp().http, ...noKey });
    expect(r).toMatchObject({ ok: false });
  });

  it("refuses text that is not a link, and links to other sites", async () => {
    expect(await coordinatesFromMapsLink("near the temple", { http: fakeHttp().http, ...noKey })).toMatchObject({ ok: false, code: "INVALID_URL" });
    for (const link of ["https://evil.example/maps/@8.7,76.7,14z", "https://google.com.evil.example/maps", "https://bit.ly/abc", "https://goo.gl/abc"]) {
      expect(await coordinatesFromMapsLink(link, { http: fakeHttp().http, ...noKey }), link).toMatchObject({ ok: false, code: "UNSUPPORTED_DOMAIN" });
    }
  });
});

describe("short links (share.google, maps.app.goo.gl, goo.gl/maps)", () => {
  it("follows maps.app.goo.gl to the full link, over https", async () => {
    const net = fakeHttp(redirect("https://www.google.com/maps/place/Vadakara+Town+Hall/data=!3d11.6084!4d75.5917"));
    const r = await coordinatesFromMapsLink("http://maps.app.goo.gl/AbC123", { http: net.http, ...noKey });
    expect(r).toMatchObject({ ok: true, latitude: 11.6084, longitude: 75.5917, source: "place_pin", name: "Vadakara Town Hall", outsideIndia: false });
    expect(r.ok && r.resolvedUrl).toBe("https://www.google.com/maps/place/Vadakara+Town+Hall/data=!3d11.6084!4d75.5917");
    expect(net.urls()).toEqual(["https://maps.app.goo.gl/AbC123"]);
  });

  it("follows goo.gl/maps and every redirect status (301, 302, 303, 307, 308)", async () => {
    for (const status of [301, 302, 303, 307, 308]) {
      const net = fakeHttp(redirect("https://maps.app.goo.gl/next", status), redirect("https://maps.google.com/?q=9.9312,76.2673", status));
      const r = await coordinatesFromMapsLink("https://goo.gl/maps/xyz", { http: net.http, ...noKey });
      expect(r, String(status)).toMatchObject({ ok: true, latitude: 9.9312, longitude: 76.2673 });
      expect(net.calls).toHaveLength(2);
    }
  });

  it("finds the full link inside a short-link page (HTML instead of a redirect)", async () => {
    const net = fakeHttp(page(`<html><a href="https://www.google.com/maps/place/Varkala/@8.73,76.71,15z/data=!3d8.7379!4d76.7163?entry=tts&amp;g_st=x">open</a></html>`));
    const r = await coordinatesFromMapsLink("https://maps.app.goo.gl/page", { http: net.http, ...noKey });
    expect(r).toMatchObject({ ok: true, latitude: 8.7379, longitude: 76.7163, source: "place_pin" });
  });

  it("an HTML page with no maps link and no position is a clear failure", async () => {
    const r = await coordinatesFromMapsLink("https://maps.app.goo.gl/empty", { http: fakeHttp(page("<html><body>Nothing here</body></html>")).http, ...noKey });
    expect(r).toMatchObject({ ok: false, code: "COORDINATES_NOT_FOUND" });
  });

  it("reads the position from a consent page's address without opening it", async () => {
    const target = encodeURIComponent("https://www.google.com/maps/search/?api=1&query=8.89,76.61");
    const net = fakeHttp(redirect(`https://consent.google.com/m?continue=${target}`));
    const r = await coordinatesFromMapsLink("https://maps.app.goo.gl/x", { http: net.http, ...noKey });
    expect(r).toMatchObject({ ok: true, latitude: 8.89, longitude: 76.61 });
    expect(net.calls).toHaveLength(1);
  });

  // The real chain seen for https://share.google/0aL9hHyr20XuRR96B (11 Dec 2026): a Google
  // search for "map of <address>", with no position and no place ID anywhere.
  const shareChain = () =>
    fakeHttp(
      redirect("https://www.google.com/share.google?q=0aL9hHyr20XuRR96B"),
      redirect("https://www.google.com/search?q=map+of+Vizhinjam+Harbour+Rd,+Keralam+695521&kgmid=/g/11abc&shndl=30", 301),
    );

  it("share.google without a key: no position, says why, and hands back the address", async () => {
    const net = shareChain();
    const r = await coordinatesFromMapsLink("https://share.google/0aL9hHyr20XuRR96B", { http: net.http, ...noKey });
    expect(r).toMatchObject({ ok: false, code: "API_KEY_MISSING", place: "Vizhinjam Harbour Rd, Keralam 695521" });
    expect(r.ok === false && r.error).toContain("Google Maps API key");
    // The search page itself is never opened.
    expect(net.urls()).toEqual(["https://share.google/0aL9hHyr20XuRR96B", "https://www.google.com/share.google?q=0aL9hHyr20XuRR96B"]);
  });

  it("share.google with a key: Places Text Search finds the place (medium confidence)", async () => {
    const chain = shareChain();
    const places = page(JSON.stringify({ places: [{ id: "ChIJabc", location: { latitude: 8.3799, longitude: 76.9905 }, displayName: { text: "Vizhinjam Harbour" }, formattedAddress: "Vizhinjam Harbour Rd, Kerala 695521" }] }));
    const http: HttpClient = async (req) => (req.url.hostname === "places.googleapis.com" ? places : chain.http(req));
    const seen: Req[] = [];
    const r = await coordinatesFromMapsLink("https://share.google/0aL9hHyr20XuRR96B", {
      http: async (req) => (seen.push(req), http(req)),
      ...withKey(),
    });
    expect(r).toMatchObject({ ok: true, latitude: 8.3799, longitude: 76.9905, source: "place_search", confidence: "medium", placeId: "ChIJabc", name: "Vizhinjam Harbour", address: "Vizhinjam Harbour Rd, Kerala 695521" });
    const call = seen.find((c) => c.url.hostname === "places.googleapis.com")!;
    expect(call.method).toBe("POST");
    expect(call.url.href).toBe("https://places.googleapis.com/v1/places:searchText");
    expect(call.headers).toMatchObject({ "x-goog-api-key": "test-key", "x-goog-fieldmask": "places.id,places.location,places.displayName,places.formattedAddress,places.addressComponents" });
    expect(JSON.parse(call.body!)).toMatchObject({ textQuery: "Vizhinjam Harbour Rd, Keralam 695521", regionCode: "IN", pageSize: 1 });
  });

  it("goes round in circles → stops; too many hops → stops", async () => {
    const loop = fakeHttp(redirect("https://maps.app.goo.gl/b"), redirect("https://maps.app.goo.gl/a"));
    expect(await coordinatesFromMapsLink("https://maps.app.goo.gl/a", { http: loop.http, ...noKey })).toMatchObject({ ok: false, error: expect.stringContaining("circles") });
    const many = fakeHttp(...Array.from({ length: 10 }, (_, i) => redirect(`https://maps.app.goo.gl/hop${i}`)));
    expect(await coordinatesFromMapsLink("https://maps.app.goo.gl/start", { http: many.http, ...noKey })).toMatchObject({ ok: false, error: expect.stringContaining("too many") });
    expect(many.calls.length).toBeLessThanOrEqual(5);
  });

  it("never follows a redirect to another host, port, user or scheme", async () => {
    for (const location of [
      "http://169.254.169.254/latest/meta-data",
      "http://127.0.0.1/maps",
      "https://10.0.0.5/maps",
      "https://www.google.com:8443/maps",
      "https://evil.example/maps",
      "file:///etc/passwd",
      "https://user@www.google.com/maps",
      "https://www.google.com.evil.example/maps",
    ]) {
      const net = fakeHttp(redirect(location));
      const r = await coordinatesFromMapsLink("https://maps.app.goo.gl/x", { http: net.http, ...noKey });
      expect(r, location).toMatchObject({ ok: false, code: "UNSUPPORTED_DOMAIN" });
      expect(net.calls).toHaveLength(1);
    }
  });

  it("a network failure or time-out is a clear error", async () => {
    const r = await coordinatesFromMapsLink("https://maps.app.goo.gl/x", { http: fakeHttp(new Error("timeout")).http, ...noKey });
    expect(r).toMatchObject({ ok: false, code: "NETWORK_ERROR", error: expect.stringContaining("Could not open") });
  });

  it("only a short-link service's own reply is read", async () => {
    const net = fakeHttp(redirect("https://www.google.com/maps/place/Somewhere"), page("<html></html>"));
    await coordinatesFromMapsLink("https://maps.app.goo.gl/x", { http: net.http, ...noKey });
    expect(net.calls.map((c) => c.readBody)).toEqual([true, false]);
  });
});

describe("Place ID and Places API (New)", () => {
  const placeLink = "https://www.google.com/maps/search/?api=1&query=Technopark&query_place_id=ChIJN1t_tDeuEmsRUsoyG83frY4";

  it("looks up a Place ID with Place Details and a field mask (high confidence)", async () => {
    const net = fakeHttp(page(JSON.stringify({ id: "ChIJN1t_tDeuEmsRUsoyG83frY4", location: { latitude: 8.5581, longitude: 76.8816 }, displayName: { text: "Technopark" }, formattedAddress: "Kazhakkoottam, Kerala" })));
    const r = await coordinatesFromMapsLink(placeLink, { http: net.http, ...withKey() });
    expect(r).toMatchObject({ ok: true, latitude: 8.5581, longitude: 76.8816, source: "place_id", confidence: "high", address: "Kazhakkoottam, Kerala" });
    expect(net.calls[0]).toMatchObject({ method: "GET", headers: { "x-goog-api-key": "test-key", "x-goog-fieldmask": "id,location,formattedAddress,addressComponents" } });
    expect(net.urls()).toEqual(["https://places.googleapis.com/v1/places/ChIJN1t_tDeuEmsRUsoyG83frY4"]);
  });

  it("without a key: a clear error naming the place, and no request", async () => {
    const net = fakeHttp();
    const r = await coordinatesFromMapsLink(placeLink, { http: net.http, ...noKey });
    expect(r).toMatchObject({ ok: false, code: "API_KEY_MISSING", place: "Technopark" });
    expect(net.calls).toEqual([]);
  });

  it("a refused key or quota is an API error that never shows the key", async () => {
    for (const status of [403, 429, 500]) {
      const r = await coordinatesFromMapsLink(placeLink, { http: fakeHttp(page('{"error":{"status":"PERMISSION_DENIED"}}', status)).http, ...withKey("secret-key-123") });
      expect(r, String(status)).toMatchObject({ ok: false, code: "API_ERROR" });
      expect(JSON.stringify(r)).not.toContain("secret-key-123");
    }
  });

  it("an answer with impossible numbers or no place is not used", async () => {
    const bad = await coordinatesFromMapsLink(placeLink, { http: fakeHttp(page(JSON.stringify({ location: { latitude: 300, longitude: 76 } }))).http, ...withKey("k") });
    expect(bad).toMatchObject({ ok: false, code: "COORDINATES_NOT_FOUND" });
    const none = await coordinatesFromMapsLink(placeLink, { http: fakeHttp(page("", 404)).http, ...withKey("k") });
    expect(none).toMatchObject({ ok: false, code: "COORDINATES_NOT_FOUND" });
  });

  it("prefers a pin in the link over any API call, and the place over the map centre", async () => {
    const pinned = fakeHttp();
    await coordinatesFromMapsLink("https://www.google.com/maps/place/X/@8.1,76.1,15z/data=!3d8.2!4d76.2", { http: pinned.http, ...withKey("k") });
    expect(pinned.calls).toEqual([]);
    const net = fakeHttp(page(JSON.stringify({ places: [{ location: { latitude: 8.5, longitude: 76.9 } }] })));
    const r = await coordinatesFromMapsLink("https://www.google.com/maps/place/Kerala+Secretariat/@8.4,76.8,12z", { http: net.http, ...withKey("k") });
    expect(r).toMatchObject({ ok: true, latitude: 8.5, longitude: 76.9, source: "place_search" });
  });

  it("with no key, a place link with a map centre falls back to the approximate centre", async () => {
    const r = await coordinatesFromMapsLink("https://www.google.com/maps/place/Kerala+Secretariat/@8.4,76.8,12z", { http: fakeHttp().http, ...noKey });
    expect(r).toMatchObject({ ok: true, latitude: 8.4, longitude: 76.8, source: "map_centre", confidence: "low" });
  });
});

describe("review fixes: free inputs, labels, limits and fallbacks", () => {
  it("plain coordinates need no request and no key (decimal or degrees)", async () => {
    const net = fakeHttp();
    for (const text of ["8.3799, 76.9905", "8.3799,76.9905", "(8.3799, 76.9905)", `8°22'47.6"N 76°59'25.8"E`]) {
      const r = await coordinatesFromMapsLink(text, { http: net.http, ...noKey });
      expect(r, text).toMatchObject({ ok: true, source: "coordinates", confidence: "high" });
      expect(r.ok && Math.abs(r.latitude - 8.3799) < 0.001 && Math.abs(r.longitude - 76.9905) < 0.001, text).toBe(true);
    }
    expect(net.calls).toEqual([]);
    expect(await coordinatesFromMapsLink("95, 200", { http: net.http, ...noKey })).toMatchObject({ ok: false });
  });

  it("labels a legacy ll= as the map centre, and a bad pin falls back to the next form", async () => {
    expect(await coordinatesFromMapsLink("https://maps.google.com/?ll=8.7,76.7&z=14", { http: fakeHttp().http, ...noKey })).toMatchObject({ ok: true, source: "map_centre" });
    expect(await coordinatesFromMapsLink("https://www.google.com/maps/place/X/data=!3d95.1!4d76.2?q=8.5,76.9", { http: fakeHttp().http, ...noKey })).toMatchObject({ ok: true, latitude: 8.5, longitude: 76.9, source: "query" });
  });

  it("takes a consent page's link only from Google's consent host, and only to Google Maps", async () => {
    for (const location of [
      `https://evil.example/?continue=${encodeURIComponent("https://www.google.com/maps?q=8.1,76.1")}`,
      "javascript:alert(1)//?q=8.1,76.1",
      `https://consent.google.com/m?continue=${encodeURIComponent("https://evil.example/maps?q=8.1,76.1")}`,
    ]) {
      const r = await coordinatesFromMapsLink("https://maps.app.goo.gl/x", { http: fakeHttp(redirect(location)).http, ...noKey });
      expect(r, location).toMatchObject({ ok: false });
    }
  });

  it("a Google 'unusual traffic' page says so", async () => {
    const r = await coordinatesFromMapsLink("https://maps.app.goo.gl/x", { http: fakeHttp(redirect("https://www.google.com/sorry/index?continue=x")).http, ...noKey });
    expect(r).toMatchObject({ ok: false, code: "NETWORK_ERROR", error: expect.stringContaining("limiting") });
  });

  it("searches near the link's map view and ignores a same-named place far away", async () => {
    const seen: Req[] = [];
    const far = page(JSON.stringify({ places: [{ location: { latitude: 11.6, longitude: 75.6 } }] })); // Vadakara, ~300 km away
    const r = await coordinatesFromMapsLink("https://www.google.com/maps/place/Town+Hall/@8.74,76.72,15z", {
      http: async (req) => (seen.push(req), far),
      ...withKey(),
    });
    expect(r).toMatchObject({ ok: true, latitude: 8.74, longitude: 76.72, source: "map_centre" });
    expect(JSON.parse(seen[0].body!).locationBias).toEqual({ circle: { center: { latitude: 8.74, longitude: 76.72 }, radius: 25000 } });
  });

  it("a Place ID Google cannot use (400) falls back to the place name", async () => {
    const link = "https://www.google.com/maps/search/?api=1&query=Technopark&query_place_id=ChIJN1t_tDeuEmsRUsoyG83frY4";
    const net = fakeHttp(page('{"error":{"status":"INVALID_ARGUMENT","message":"Not a valid Place ID."}}', 400), page(JSON.stringify({ places: [{ location: { latitude: 8.5581, longitude: 76.8816 } }] })));
    const r = await coordinatesFromMapsLink(link, { http: net.http, ...withKey() });
    expect(r).toMatchObject({ ok: true, source: "place_search", latitude: 8.5581 });
    const bad = await coordinatesFromMapsLink(link, { http: fakeHttp(page('{"error":{"status":"INVALID_ARGUMENT","details":[{"reason":"API_KEY_INVALID"}]}}', 400)).http, ...withKey() });
    expect(bad).toMatchObject({ ok: false, code: "API_ERROR", error: expect.stringContaining("refused the Maps API key") });
  });

  it("stops when the office's daily allowance is used up (no request to Google)", async () => {
    const net = fakeHttp();
    const r = await coordinatesFromMapsLink("https://www.google.com/maps/place/Kerala+Secretariat", { http: net.http, apiKey: "k", claim: async () => ({ ok: false, limit: 100 }) });
    expect(r).toMatchObject({ ok: false, code: "API_ERROR", error: expect.stringContaining("used up") });
    expect(net.calls).toEqual([]);
  });

  it("the whole look-up has one deadline, however many hops", async () => {
    let t = 0;
    const slow: HttpClient = async (req) => {
      t += 5000; // every hop takes 5 s
      expect(req.timeoutMs).toBeLessThanOrEqual(12_000);
      return redirect(`https://maps.app.goo.gl/hop${t}`);
    };
    const r = await coordinatesFromMapsLink("https://maps.app.goo.gl/start", { http: slow, ...noKey, now: () => t });
    expect(r).toMatchObject({ ok: false, code: "NETWORK_ERROR", error: expect.stringContaining("too long") });
    expect(t).toBeLessThanOrEqual(15_000);
  });
});

describe("network guard", () => {
  it("guardedHttp refuses IP addresses and non-Google hosts before connecting", async () => {
    for (const u of ["https://127.0.0.1/", "https://2130706433/", "https://[::1]/", "https://evil.example/", "https://www.google.com:8443/maps"]) {
      await expect(guardedHttp({ method: "GET", url: new URL(u), readBody: false }), u).rejects.toThrow(/refused/);
    }
  });

  it("blocks private, loopback, link-local, metadata and mapped addresses", () => {
    for (const a of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::7f00:1", "2002:7f00:1::1", "64:ff9b:1::a9fe:a9fe", "100::1", "2001::1", "2001:db8::1", "not-an-ip"]) {
      expect(isBlockedAddress(a), a).toBe(true);
    }
    for (const a of ["142.250.183.78", "8.8.8.8", "2404:6800:4007:80a::200e"]) expect(isBlockedAddress(a), a).toBe(false);
  });

  it("limits look-ups per person", () => {
    const t = 1_000_000;
    for (let i = 0; i < 10; i++) expect(allowLookup("u1", t + i)).toBe(true);
    expect(allowLookup("u1", t + 11)).toBe(false);
    expect(allowLookup("u2", t + 11)).toBe(true);
    expect(allowLookup("u1", t + 61_000)).toBe(true);
  });
});

// Links whose place Google Maps shows rightly but the look-up got wrong (23 Dec 2026).
describe("the exact place of a link shared from a phone", () => {
  // The two halves of Google's feature id are the Place ID; the second is the CID in decimal.
  const FEATURE = "0x876c7435bf9c31b3:0xc3f2ee6ae4a3fedf";
  const PLACE_ID = "ChIJszGcvzV0bIcR3_6j5Gru8sM";
  const CID = "14119609924629823199";
  const phone = `https://maps.google.com/?q=Town+Hall,+Main+Road,+Kerala&ftid=${FEATURE}&entry=gps`;
  const hit = (over: object = {}) => ({ id: "ChIJother_place_1234", location: { latitude: 9.99, longitude: 76.3 }, displayName: { text: "Town Hall" }, googleMapsUri: "https://maps.google.com/?cid=999", ...over });

  it("asks for the place itself, not for a place with the same name", async () => {
    for (const link of [phone, `https://www.google.com/maps/place/Town+Hall/data=!4m2!3m1!1s${FEATURE}?entry=gps`]) {
      const net = fakeHttp(page(JSON.stringify({ id: PLACE_ID, location: { latitude: 8.7379, longitude: 76.7163 }, formattedAddress: "Main Road" })));
      const r = await coordinatesFromMapsLink(link, { http: net.http, ...withKey() });
      expect(r, link).toMatchObject({ ok: true, latitude: 8.7379, longitude: 76.7163, source: "place_id", confidence: "high" });
      expect(net.urls()).toEqual([`https://places.googleapis.com/v1/places/${PLACE_ID}`]);
    }
  });

  it("when Google does not know that id, only the search result with the same CID is used", async () => {
    const right = hit({ id: "ChIJright_place_1234", location: { latitude: 8.7379, longitude: 76.7163 }, googleMapsUri: `https://maps.google.com/?cid=${CID}&g_mp=x` });
    for (const status of [400, 404]) {
      const net = fakeHttp(page("{}", status), page(JSON.stringify({ places: [hit(), right] })));
      const r = await coordinatesFromMapsLink(phone, { http: net.http, ...withKey() });
      expect(r, String(status)).toMatchObject({ ok: true, latitude: 8.7379, longitude: 76.7163, placeId: "ChIJright_place_1234", confidence: "high" });
    }
  });

  it("another place with the same name is never filled in", async () => {
    const net = fakeHttp(page("{}", 404), page(JSON.stringify({ places: [hit()] })));
    const r = await coordinatesFromMapsLink(phone, { http: net.http, ...withKey() });
    expect(r).toMatchObject({ ok: false, code: "COORDINATES_NOT_FOUND" });
  });

  it("a refused key is still said, not hidden by the search", async () => {
    const net = fakeHttp(page('{"error":{"status":"PERMISSION_DENIED"}}', 403));
    expect(await coordinatesFromMapsLink(phone, { http: net.http, ...withKey() })).toMatchObject({ ok: false, code: "API_ERROR" });
    expect(net.calls).toHaveLength(1);
  });

  it("reads the link out of the text a phone shares with it", async () => {
    for (const text of ["Town Hall\nhttps://maps.google.com/?q=8.7379,76.7163", "Town Hallhttps://maps.google.com/?q=8.7379,76.7163"]) {
      expect(await coordinatesFromMapsLink(text, { http: fakeHttp().http, ...noKey }), text).toMatchObject({ ok: true, latitude: 8.7379, longitude: 76.7163 });
    }
    expect(await coordinatesFromMapsLink("see https://evil.example/?u=https://www.google.com/maps/@8.7,76.7,14z", { http: fakeHttp().http, ...noKey })).toMatchObject({ ok: false });
  });
});
