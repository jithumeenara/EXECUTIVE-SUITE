// The test server's Google: answers for Places and Routes inside the process, so no test ever calls
// Google or uses a real key. Loaded before Next.js by scripts/e2e-env.mjs (NODE_OPTIONS --import).
import https from "node:https";
import { createHash } from "node:crypto";
import { syncBuiltinESMExports } from "node:module";
import { EventEmitter } from "node:events";

// Only ever inside the test server: refuse to load beside any other database.
if (!/\/executive_suite_mp_e2e$/.test(process.env.DATABASE_URL ?? "")) throw new Error("fake-google.mjs is for the e2e test server only");

const HOSTS = ["places.googleapis.com", "routes.googleapis.com"];
const PLACES = {
  ChIJfakeTownHall01: { name: "E2E Town Hall", detail: "Vadakara, Kerala", latitude: 11.6084, longitude: 75.5917 },
  ChIJfakeTownHall02: { name: "E2E Town Hall", detail: "Kollam, Kerala", latitude: 8.8932, longitude: 76.6141 },
};

function answer(url, key, body) {
  if (key.startsWith("fake-refused")) return [403, { error: { status: "PERMISSION_DENIED" } }];
  if (url.pathname === "/v1/places:autocomplete") {
    if (/nowhere/i.test(body.input)) return [200, {}];
    return [200, { suggestions: Object.entries(PLACES).map(([placeId, p]) => ({ placePrediction: { placeId, structuredFormat: { mainText: { text: p.name }, secondaryText: { text: p.detail } } } })) }];
  }
  const p = PLACES[url.pathname.split("/").pop()];
  if (url.pathname.startsWith("/v1/places/")) return p ? [200, { id: url.pathname.split("/").pop(), location: { latitude: p.latitude, longitude: p.longitude }, formattedAddress: p.detail }] : [404, {}];
  if (url.pathname === "/directions/v2:computeRoutes") return [200, { routes: [{ distanceMeters: 54321, duration: "5025s" }] }];
  return [404, {}];
}

const real = https.request;
https.request = function request(target, options, onReply) {
  const url = target instanceof URL ? target : null;
  if (!url || !HOSTS.includes(url.hostname)) return real.apply(this, arguments);
  const req = new EventEmitter();
  let sent = "";
  req.write = (chunk) => ((sent += chunk), true);
  req.destroy = () => req;
  req.end = () => {
    const [status, json] = answer(url, String(options.headers["x-goog-api-key"]), sent ? JSON.parse(sent) : {});
    // A little later, as a real answer: a second tap meanwhile must do nothing.
    setTimeout(() => {
      const res = new EventEmitter();
      Object.assign(res, { statusCode: status, headers: {}, resume() {}, destroy() {} });
      onReply(res);
      res.emit("data", Buffer.from(JSON.stringify(json)));
      res.emit("close");
      req.emit("close");
    }, 150);
    return req;
  };
  return req;
};
syncBuiltinESMExports();

// Have I Been Pwned, the same way: the test server never sends even a hash prefix out. One fixed
// test password counts as breached (BREACHED_TEST_PASSWORD in the tests), every other is clean.
const BREACHED = "E2E-breached-pass-0001";
const breachedHash = createHash("sha1").update(BREACHED).digest("hex").toUpperCase();
const realFetch = globalThis.fetch;
globalThis.fetch = function fetch(input) {
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
  let url;
  try {
    url = new URL(String(href));
  } catch {
    return realFetch.apply(this, arguments);
  }
  if (url.hostname !== "api.pwnedpasswords.com") return realFetch.apply(this, arguments);
  const prefix = url.pathname.split("/").pop()?.toUpperCase() ?? "";
  const lines = ["0000000000000000000000000000000000A:0"];
  if (prefix === breachedHash.slice(0, 5)) lines.push(`${breachedHash.slice(5)}:5`);
  return Promise.resolve(new Response(lines.join("\r\n"), { status: 200, headers: { "content-type": "text/plain" } }));
};
