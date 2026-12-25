import { describe, expect, it } from "vitest";
import { createDecipheriv, createECDH, createPublicKey, generateKeyPairSync, hkdfSync, randomBytes, verify } from "node:crypto";
import { browserLabel, encryptPayload, isPushKey, newVapidKeys, pushHostAllowed, vapidAuthorization } from "@/lib/web-push";

// NTF-03: web push without an outside package (RFC 8291 message encryption, RFC 8292 VAPID).
const b64u = (b: Buffer) => b.toString("base64url");

/** The browser's side of RFC 8291, written apart from the code under test. */
function decrypt(body: Buffer, uaPrivate: Buffer, uaPublic: Buffer, auth: Buffer): string {
  const salt = body.subarray(0, 16);
  const rs = body.readUInt32BE(16);
  const idlen = body[20];
  const asPublic = body.subarray(21, 21 + idlen);
  const ciphertext = body.subarray(21 + idlen);
  expect(rs).toBeGreaterThanOrEqual(ciphertext.length);
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(uaPrivate);
  const shared = ecdh.computeSecret(asPublic);
  const ikm = Buffer.from(hkdfSync("sha256", shared, auth, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const d = createDecipheriv("aes-128-gcm", cek, nonce);
  d.setAuthTag(ciphertext.subarray(ciphertext.length - 16));
  const plain = Buffer.concat([d.update(ciphertext.subarray(0, ciphertext.length - 16)), d.final()]);
  expect(plain[plain.length - 1]).toBe(2); // the last (only) record
  return plain.subarray(0, plain.length - 1).toString("utf8");
}

describe("message encryption (aes128gcm)", () => {
  it("can be read only with the browser's keys, and differs every time", () => {
    const ua = createECDH("prime256v1");
    ua.generateKeys();
    const auth = randomBytes(16);
    const keys = { p256dh: b64u(ua.getPublicKey()), auth: b64u(auth) };
    const text = JSON.stringify({ title: "“Varkala visit” moved to 11:30", url: "/programmes/1" });
    const one = encryptPayload(keys, text);
    const two = encryptPayload(keys, text);
    expect(decrypt(one, ua.getPrivateKey(), ua.getPublicKey(), auth)).toBe(text);
    expect(one.equals(two)).toBe(false);
    const other = createECDH("prime256v1");
    other.generateKeys();
    expect(() => decrypt(one, other.getPrivateKey(), other.getPublicKey(), auth)).toThrow();
  });

  it("refuses keys that are not a browser's", () => {
    expect(() => encryptPayload({ p256dh: "abc", auth: b64u(randomBytes(16)) }, "x")).toThrow();
    const ua = createECDH("prime256v1");
    ua.generateKeys();
    expect(() => encryptPayload({ p256dh: b64u(ua.getPublicKey()), auth: "short" }, "x")).toThrow();
  });
});

describe("VAPID", () => {
  it("signs a token for the push service's origin that the public key verifies", () => {
    const keys = newVapidKeys();
    const now = new Date("2026-12-17T10:00:00Z");
    const header = vapidAuthorization(new URL("https://fcm.googleapis.com/fcm/send/abc"), keys, "https://es.example.in", now);
    const m = /^vapid t=([^,]+), k=(.+)$/.exec(header)!;
    expect(m[2]).toBe(keys.publicKey);
    const [h, c, s] = m[1].split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString())).toEqual({ typ: "JWT", alg: "ES256" });
    const claims = JSON.parse(Buffer.from(c, "base64url").toString());
    expect(claims.aud).toBe("https://fcm.googleapis.com");
    expect(claims.sub).toBe("https://es.example.in");
    expect(claims.exp).toBe(Math.floor(now.getTime() / 1000) + 12 * 3600);
    const raw = Buffer.from(keys.publicKey, "base64url");
    const jwk = { kty: "EC", crv: "P-256", x: b64u(raw.subarray(1, 33)), y: b64u(raw.subarray(33, 65)) };
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key: createPublicKey({ key: jwk, format: "jwk" }), dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"))).toBe(true);
    const stranger = generateKeyPairSync("ec", { namedCurve: "P-256" }).publicKey;
    expect(verify("sha256", Buffer.from(`${h}.${c}`), { key: stranger, dsaEncoding: "ieee-p1363" }, Buffer.from(s, "base64url"))).toBe(false);
  });
});

describe("where push messages may go", () => {
  it("allows only the browsers' own push services over https", () => {
    for (const ok of ["https://fcm.googleapis.com/fcm/send/x", "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/Q", "https://wns2-par02p.notify.windows.com/w/?token=x"]) expect(pushHostAllowed(ok), ok).toBe(true);
    for (const bad of [
      "http://fcm.googleapis.com/fcm/send/x",
      "https://fcm.googleapis.com.evil.in/x",
      "https://evil.in/fcm.googleapis.com",
      "https://127.0.0.1/x",
      "https://localhost/x",
      "https://user:pw@fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://notify.windows.com.evil.in/x",
      "not a url",
      "https://" + "a".repeat(2100) + ".notify.windows.com/x",
    ])
      expect(pushHostAllowed(bad), bad).toBe(false);
  });

  it("names the browser plainly, without the full user agent", () => {
    expect(browserLabel("Mozilla/5.0 (Linux; Android 14; SM-A546E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")).toBe("Chrome on Android");
    expect(browserLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1")).toBe("Safari on iPhone");
    expect(browserLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0")).toBe("Edge on Windows");
    expect(browserLabel("Mozilla/5.0 (X11; Linux x86_64; rv:133.0) Gecko/20100101 Firefox/133.0")).toBe("Firefox on Linux");
    expect(browserLabel("")).toBe("Browser");
  });
});

it("takes only a real point of the curve as a browser's key", () => {
  expect(isPushKey(newVapidKeys().publicKey)).toBe(true);
  expect(isPushKey(b64u(Buffer.concat([Buffer.from([4]), Buffer.alloc(64, 7)])))).toBe(false);
  expect(isPushKey(b64u(Buffer.alloc(65)))).toBe(false);
  expect(isPushKey("")).toBe(false);
});
