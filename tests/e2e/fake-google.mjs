// The test server's Google: answers for Places and Routes inside the process, so no test ever calls
// Google or uses a real key. Loaded before Next.js by scripts/e2e-env.mjs (NODE_OPTIONS --import).
import https from "node:https";
import { createHash } from "node:crypto";
import { syncBuiltinESMExports } from "node:module";
import { EventEmitter } from "node:events";
import { appendFileSync, existsSync, readFileSync, rmSync } from "node:fs";

// Only ever inside the test server: refuse to load beside any other database.
if (!/\/executive_suite_mp2_e2e$/.test(process.env.DATABASE_URL ?? "")) throw new Error("fake-google.mjs is for the e2e test server only");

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

// A phone's push service: what it gets is written down (it cannot be read: only the browser can open it).
const PUSH_HOST = "fcm.googleapis.com";
function push(url, onReply) {
  const req = new EventEmitter();
  req.write = () => true;
  req.destroy = () => req;
  req.end = (body) => {
    const status = url.pathname.includes("gone") ? 410 : url.pathname.includes("trouble") ? 503 : 201;
    appendFileSync(`${process.env.E2E_TELEGRAM_DIR}/push.jsonl`, `${JSON.stringify({ path: url.pathname, bytes: body?.length ?? 0, status })}\n`);
    setTimeout(() => {
      const res = new EventEmitter();
      Object.assign(res, { statusCode: status, headers: {}, resume() {}, destroy() {} });
      onReply(res);
      req.emit("close");
    }, 20);
    return req;
  };
  return req;
}

const real = https.request;
https.request = function request(target, options, onReply) {
  const url = target instanceof URL ? target : null;
  if (url?.hostname === PUSH_HOST) return push(url, onReply);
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

// Telegram, the same way: no test ever writes to a real chat. Every call of the test server and the
// test worker is written to a file, and what "people" send is read from another (tests/e2e/telegram.ts).
const TG_DIR = process.env.E2E_TELEGRAM_DIR;
const withoutTelegram = globalThis.fetch;
globalThis.fetch = function fetch(input, init) {
  const href = typeof input === "string" ? input : input instanceof URL ? input.href : input?.url;
  const m = /^https:\/\/api\.telegram\.org\/bot([^/]+)\/(\w+)$/.exec(String(href));
  if (!m) return withoutTelegram.apply(this, arguments);
  const params = JSON.parse(String(init?.body ?? "{}"));
  const reply = (result) => Promise.resolve(Response.json({ ok: true, result }));
  const no = (code, description) => Promise.resolve(Response.json({ ok: false, error_code: code, description }, { status: code }));
  if (!TG_DIR) return no(500, "no test folder");
  // Telegram cannot be reached while this file is there (tests/e2e/telegram.ts, telegramDown).
  if (existsSync(`${TG_DIR}/down`)) return Promise.reject(new TypeError("fetch failed"));
  if (m[2] === "getMe") return m[1].includes("wrong") ? no(401, "Unauthorized") : reply({ id: 1, is_bot: true, username: "es_test_bot" });
  // Another program's address is on the bot while this file is there (tests/e2e/telegram.ts, webhookLeft).
  if (m[2] === "getUpdates" && existsSync(`${TG_DIR}/webhook`)) return no(409, "Conflict: can't use getUpdates method while webhook is active; use deleteWebhook to delete the webhook first");
  if (m[2] === "deleteWebhook") {
    rmSync(`${TG_DIR}/webhook`, { force: true });
    appendFileSync(`${TG_DIR}/sent.jsonl`, `${JSON.stringify({ method: m[2], ...params })}\n`);
    return reply(true);
  }
  if (m[2] === "getUpdates") {
    const inbox = existsSync(`${TG_DIR}/inbox.json`) ? JSON.parse(readFileSync(`${TG_DIR}/inbox.json`, "utf8")) : [];
    return reply(inbox.filter((u) => u.update_id >= (params.offset ?? 0)));
  }
  // Chats that end in 403 have blocked the bot.
  if (String(params.chat_id ?? "").endsWith("403")) return no(403, "Forbidden: bot was blocked by the user");
  const message_id = Math.floor(performance.timeOrigin % 1e6) * 1000 + tgCount++;
  appendFileSync(`${TG_DIR}/sent.jsonl`, `${JSON.stringify({ method: m[2], ...params, result_id: message_id })}\n`);
  return reply(m[2] === "sendMessage" ? { message_id } : true);
};
let tgCount = 1;
