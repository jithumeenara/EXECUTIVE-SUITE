import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/server/system-settings", () => ({ getSecret: async () => null, getSetting: async () => null }));
vi.mock("@/lib/db", () => ({ prisma: {} }));
const { placeById, roadBetween, suggestPlaces } = await import("@/server/maps-search");
type HttpClient = import("@/server/maps-link").HttpClient;

/** A fake Google: one answer for everything, and what was asked. Nothing leaves the machine. */
function google(status: number, body: unknown, allowed = true) {
  const asked: Parameters<HttpClient>[0][] = [];
  const claimed: string[] = [];
  const http: HttpClient = async (req) => (asked.push(req), { status, location: null, body: typeof body === "string" ? body : JSON.stringify(body) });
  return { asked, claimed, deps: { http, key: "secret-key", claim: async (call: string) => (claimed.push(call), { ok: allowed, limit: 300 }) } };
}
const S = "11111111-1111-4111-8111-111111111111";
const A = { latitude: 8.5, longitude: 76.9 };
const B = { latitude: 9.9, longitude: 76.2 };

describe("places by name", () => {
  const prediction = (id: unknown, main: unknown, second?: unknown) => ({ placePrediction: { placeId: id, structuredFormat: { mainText: { text: main }, secondaryText: { text: second } } } });

  it("asks for places in India in one call, with only the fields it shows", async () => {
    const g = google(200, { suggestions: [prediction("ChIJabcdef01", "Town Hall", "Vadakara, Kerala"), prediction("ChIJabcdef02", "Town Hall Road")] });
    expect(await suggestPlaces("Town Hall", S, g.deps)).toEqual({ ok: true, value: [{ id: "ChIJabcdef01", name: "Town Hall", detail: "Vadakara, Kerala" }, { id: "ChIJabcdef02", name: "Town Hall Road", detail: "" }] });
    expect(g.claimed).toEqual(["suggest"]);
    expect(g.asked).toHaveLength(1);
    expect(g.asked[0].url.href).toBe("https://places.googleapis.com/v1/places:autocomplete");
    expect(g.asked[0].headers).toMatchObject({ "x-goog-api-key": "secret-key" });
    expect(JSON.parse(g.asked[0].body!)).toMatchObject({ input: "Town Hall", sessionToken: S, includedRegionCodes: ["in"] });
  });

  it("leaves out answers that cannot be used, shows five at most, and cleans the text", async () => {
    const odd = [{}, { queryPrediction: {} }, prediction("../x", "Bad id"), prediction(5, "No id"), prediction("ChIJabcdef03", ""), prediction("ChIJabcdef04", "Hall\u202e\u0000", 7)];
    expect(await suggestPlaces("Hall", S, google(200, { suggestions: odd }).deps)).toEqual({ ok: false, why: "none" });
    const many = Array.from({ length: 9 }, (_, i) => prediction(`ChIJabcdef1${i}`, `Hall\u202e ${i}`));
    const r = await suggestPlaces("Hall", S, google(200, { suggestions: many }).deps);
    expect(r.ok && r.value.map((p) => p.name)).toEqual(["Hall 0", "Hall 1", "Hall 2", "Hall 3", "Hall 4"]);
  });

  it("a chosen place: its country, state and district from the address parts", async () => {
    const parts = [
      { longText: "Vadakara", shortText: "Vadakara", types: ["locality", "political"] },
      { longText: "Kozhikode", shortText: "Kozhikode", types: ["administrative_area_level_3", "political"] },
      { longText: "Kerala", shortText: "KL", types: ["administrative_area_level_1", "political"] },
      { longText: "India", shortText: "IN", types: ["country", "political"] },
    ];
    const g = google(200, { id: "ChIJabcdef01", location: { latitude: 11.6, longitude: 75.59 }, formattedAddress: "Vadakara, Kerala", addressComponents: parts });
    expect(await placeById("ChIJabcdef01", S, g.deps)).toMatchObject({ ok: true, value: { region: { country: "India", state: "Kerala", district: "Kozhikode" } } });
  });

  it("a chosen place: its point and address, in the same search session", async () => {
    const g = google(200, { id: "ChIJabcdef01", location: { latitude: 11.6, longitude: 75.59 }, formattedAddress: "Vadakara, Kerala" });
    expect(await placeById("ChIJabcdef01", S, g.deps)).toMatchObject({ ok: true, value: { lat: 11.6, lng: 75.59, address: "Vadakara, Kerala" } });
    expect(g.asked[0].url.href).toBe(`https://places.googleapis.com/v1/places/ChIJabcdef01?sessionToken=${S}`);
    expect(g.asked[0].headers).toMatchObject({ "x-goog-fieldmask": "id,location,formattedAddress,addressComponents" }); // a name would cost more; the address parts are Essentials too
    expect(g.claimed).toEqual(["details"]);
  });
});

describe("the road between two places", () => {
  it("km to one decimal and minutes up to five, without traffic (the free kind)", async () => {
    const g = google(200, { routes: [{ distanceMeters: 54321, duration: "5025s" }] });
    expect(await roadBetween(A, B, g.deps)).toEqual({ ok: true, value: { km: 54.3, minutes: 85 } });
    expect(g.asked[0].url.href).toBe("https://routes.googleapis.com/directions/v2:computeRoutes");
    expect(JSON.parse(g.asked[0].body!)).toMatchObject({ travelMode: "DRIVE", routingPreference: "TRAFFIC_UNAWARE" });
    expect(g.asked[0].headers).toMatchObject({ "x-goog-fieldmask": "routes.distanceMeters,routes.duration" });
    expect(g.claimed).toEqual(["route"]);
  });
  it("no road, or an answer that makes no sense, is not a road", async () => {
    for (const body of [{}, { routes: [] }, { routes: [{ duration: "5s" }] }, { routes: [{ distanceMeters: 0, duration: "5s" }] }, { routes: [{ distanceMeters: 10, duration: "soon" }] }, null])
      expect(await roadBetween(A, B, google(200, body).deps), JSON.stringify(body)).toEqual({ ok: false, why: "none" });
  });
});

describe("when Google cannot be asked", () => {
  it("no key, or today's free amount used up: nothing is sent", async () => {
    const g = google(200, {}, false);
    expect(await roadBetween(A, B, g.deps)).toEqual({ ok: false, why: "used-up" });
    expect(await roadBetween(A, B, { ...g.deps, key: null })).toEqual({ ok: false, why: "no-key" });
    expect(g.asked).toEqual([]);
    expect(g.claimed).toEqual(["route"]);
  });
  it("a refused key, a busy Google and a broken answer are told apart, and the key is never in the answer", async () => {
    const cases: [number, unknown, string][] = [
      [403, { error: { status: "PERMISSION_DENIED" } }, "key"],
      [400, { error: { details: [{ reason: "API_KEY_INVALID" }] } }, "key"],
      [400, { error: { status: "INVALID_ARGUMENT" } }, "none"],
      [429, {}, "busy"],
      [500, {}, "busy"],
      [200, "<html>", "busy"],
    ];
    for (const [status, body, why] of cases) {
      const r = await suggestPlaces("secret-key", S, google(status, body).deps);
      expect(r, `${status} ${why}`).toEqual({ ok: false, why });
    }
    const broken: HttpClient = async () => {
      throw new Error("timeout secret-key");
    };
    expect(await roadBetween(A, B, { ...google(200, {}).deps, http: broken })).toEqual({ ok: false, why: "busy" });
  });
});
