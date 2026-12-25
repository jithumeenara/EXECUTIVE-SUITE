// Web push without an outside package (NTF-03): RFC 8291 message encryption (aes128gcm) and RFC 8292
// VAPID, with Node's own crypto. Messages go only to the browsers' own push services.
import { createCipheriv, createECDH, createPrivateKey, ECDH, hkdfSync, randomBytes, sign } from "node:crypto";

const b64u = (b: Buffer) => b.toString("base64url");
const RECORD_SIZE = 4096;

export interface BrowserKeys {
  /** The browser's P-256 public key, base64url (65 bytes uncompressed). */
  p256dh: string;
  /** The browser's auth secret, base64url (16 bytes). */
  auth: string;
}

export interface VapidKeys {
  /** base64url, 65 bytes uncompressed: given to browsers when they subscribe. */
  publicKey: string;
  /** base64url, 32 bytes: sealed in System configuration, never leaves the server. */
  privateKey: string;
}

/** A real point of the P-256 curve, uncompressed: anything else could never be written to. */
export function isPushKey(p256dh: string): boolean {
  const raw = Buffer.from(p256dh, "base64url");
  if (raw.length !== 65 || raw[0] !== 4) return false;
  try {
    ECDH.convertKey(raw, "prime256v1");
    return true;
  } catch {
    return false;
  }
}

export function newVapidKeys(): VapidKeys {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { publicKey: b64u(ecdh.getPublicKey()), privateKey: b64u(ecdh.getPrivateKey()) };
}

/** The body of one push message, readable only by the browser that holds `keys`. */
export function encryptPayload(keys: BrowserKeys, text: string): Buffer {
  const uaPublic = Buffer.from(keys.p256dh, "base64url");
  const auth = Buffer.from(keys.auth, "base64url");
  if (uaPublic.length !== 65 || uaPublic[0] !== 4) throw new Error("Not a browser push key.");
  if (auth.length !== 16) throw new Error("Not a browser push secret.");
  const as = createECDH("prime256v1");
  as.generateKeys();
  const asPublic = as.getPublicKey();
  const shared = as.computeSecret(uaPublic);
  const salt = randomBytes(16);
  const ikm = Buffer.from(hkdfSync("sha256", shared, auth, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32));
  const cek = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const plain = Buffer.concat([Buffer.from(text, "utf8"), Buffer.from([2])]);
  if (plain.length + 16 > RECORD_SIZE) throw new Error("Push message too long.");
  const cipher = createCipheriv("aes-128-gcm", cek, nonce);
  const sealed = Buffer.concat([cipher.update(plain), cipher.final(), cipher.getAuthTag()]);
  const header = Buffer.alloc(21);
  salt.copy(header, 0);
  header.writeUInt32BE(RECORD_SIZE, 16);
  header[20] = asPublic.length;
  return Buffer.concat([header, asPublic, sealed]);
}

/** `Authorization` header for one push service (its origin), valid 12 hours. `subject`: the app's address. */
export function vapidAuthorization(endpoint: URL, keys: VapidKeys, subject: string, now = new Date()): string {
  const pub = Buffer.from(keys.publicKey, "base64url");
  const key = createPrivateKey({ key: { kty: "EC", crv: "P-256", x: b64u(pub.subarray(1, 33)), y: b64u(pub.subarray(33, 65)), d: keys.privateKey }, format: "jwk" });
  const part = (o: object) => b64u(Buffer.from(JSON.stringify(o)));
  const unsigned = `${part({ typ: "JWT", alg: "ES256" })}.${part({ aud: endpoint.origin, exp: Math.floor(now.getTime() / 1000) + 12 * 3600, sub: subject })}`;
  const sig = sign("sha256", Buffer.from(unsigned), { key, dsaEncoding: "ieee-p1363" });
  return `vapid t=${unsigned}.${b64u(sig)}, k=${keys.publicKey}`;
}

/** Push services of Chrome/Android, Firefox, Safari/iPhone and Edge. Exact names or exact suffixes only. */
const EXACT = new Set(["fcm.googleapis.com", "android.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"]);
const SUFFIX = [".notify.windows.com", ".push.apple.com"];

export function pushHostAllowed(endpoint: string): boolean {
  if (endpoint.length > 2000) return false;
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" || u.port || u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  return EXACT.has(host) || SUFFIX.some((s) => host.endsWith(s) && /^[a-z0-9-]+$/.test(host.slice(0, -s.length)));
}

/** "Chrome on Android": enough to tell one's own browsers apart, nothing more is kept. */
export function browserLabel(ua: string): string {
  const browser = /Edg\//.test(ua) ? "Edge" : /Firefox\//.test(ua) ? "Firefox" : /SamsungBrowser\//.test(ua) ? "Samsung Internet" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : null;
  const os = /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /Android/.test(ua) ? "Android" : /Windows/.test(ua) ? "Windows" : /Mac OS X/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : null;
  if (!browser) return os ? `Browser on ${os}` : "Browser";
  return os ? `${browser} on ${os}` : browser;
}
