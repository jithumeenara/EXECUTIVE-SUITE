import "server-only";
import { createHash } from "node:crypto";
import { request as httpsRequest } from "node:https";
import { prisma } from "@/lib/db";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { sealSecret } from "@/lib/secret-box";
import { oneLine } from "@/lib/schedule-alerts";
import { sendNow } from "@/lib/quiet-hours";
import { encryptPayload, newVapidKeys, pushHostAllowed, vapidAuthorization, type BrowserKeys, type VapidKeys } from "@/lib/web-push";
import { getSecret, getSetting, getTwoFactorPolicy } from "@/server/system-settings";
import { telegramRole } from "@/server/telegram/links";
import { guardedLookup } from "@/server/maps-link";
import { appUrl } from "@/server/telegram/outbox";

// Web push (NTF-03): bell notices sent to the browsers a person turned on in Settings → Alerts. Like
// Telegram, a message carries the title and a link into the app only. Telegram stays the backup.

export const MAX_BROWSERS = 5;
const MAX_ATTEMPTS = 5;
const MAX_AGE_MS = 24 * 3600_000;
const TIMEOUT_MS = 10_000;
/** A browser that failed this many times in a row is forgotten (it will ask again when turned on). */
const MAX_FAILURES = 5;

/** The office's VAPID keys, made once (under a lock) and kept in System configuration; the private one sealed. */
export async function vapidKeys(): Promise<VapidKeys> {
  const publicKey = await getSetting("push.vapidPublic");
  const privateKey = publicKey ? await getSecret("push.vapidPrivate") : null;
  if (publicKey && privateKey) return { publicKey, privateKey };
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('push-vapid', 0))`;
    const [pub, priv] = await Promise.all([tx.systemSetting.findUnique({ where: { key: "push.vapidPublic" } }), tx.systemSetting.findUnique({ where: { key: "push.vapidPrivate" } })]);
    if (pub && priv) return { publicKey: pub.value, privateKey: (await getSecret("push.vapidPrivate"))! };
    const keys = newVapidKeys();
    await tx.systemSetting.upsert({ where: { key: "push.vapidPublic" }, create: { key: "push.vapidPublic", value: keys.publicKey }, update: { value: keys.publicKey, secret: false } });
    await tx.systemSetting.upsert({ where: { key: "push.vapidPrivate" }, create: { key: "push.vapidPrivate", value: sealSecret(keys.privateKey, "push.vapidPrivate"), secret: true }, update: { value: sealSecret(keys.privateKey, "push.vapidPrivate"), secret: true } });
    return keys;
  });
}

export const endpointHash = (endpoint: string) => createHash("sha256").update(endpoint).digest("hex");

export interface StoredBrowser extends BrowserKeys {
  endpoint: string;
}

export const sealBrowser = (b: StoredBrowser) => sealField(JSON.stringify(b), FIELD.pushBrowser)!;

function openBrowser(sealed: string): StoredBrowser | null {
  try {
    const b = JSON.parse(openField(sealed, FIELD.pushBrowser) ?? "null") as StoredBrowser | null;
    return b && pushHostAllowed(b.endpoint) ? b : null;
  } catch {
    return null;
  }
}

/** One POST to a push service: allowed hosts only, public addresses only, no redirects, time limited. */
function post(url: URL, headers: Record<string, string>, body: Buffer): Promise<number> {
  return new Promise((resolve, reject) => {
    if (!pushHostAllowed(url.href)) return reject(new Error("refused host"));
    const req = httpsRequest(url, { method: "POST", headers: { ...headers, "content-length": String(body.length) }, lookup: guardedLookup as never, timeout: TIMEOUT_MS }, (res) => {
      res.resume();
      resolve(res.statusCode ?? 0);
    });
    const overall = setTimeout(() => req.destroy(new Error("timeout")), TIMEOUT_MS);
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", (e) => {
      clearTimeout(overall);
      reject(e);
    });
    req.on("close", () => clearTimeout(overall));
    req.end(body);
  });
}

export type PushOutcome = "sent" | "gone" | "failed";

/** Sends one message to one browser. 404/410: the browser dropped it, so it is forgotten. */
export async function pushTo(b: StoredBrowser, message: { title: string; url: string; tag: string }, keys: VapidKeys, urgent: boolean): Promise<PushOutcome> {
  const url = new URL(b.endpoint);
  const body = encryptPayload(b, JSON.stringify(message));
  try {
    const status = await post(url, { authorization: vapidAuthorization(url, keys, appUrl()), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(urgent ? 3600 : 24 * 3600), urgency: urgent ? "high" : "normal" }, body);
    if (status === 404 || status === 410) return "gone";
    return status >= 200 && status < 300 ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

/**
 * Worker job: waiting bell notices to the person's browsers. Critical first; quiet hours and the
 * person's choice count (src/lib/quiet-hours.ts). A notice made before a browser was turned on is
 * not sent to it. Returns how many notices went out.
 */
export async function runPushAlerts(now = new Date(), limit = 30): Promise<number> {
  const waiting = await prisma.notification.findMany({
    where: { pushSentAt: null, pushAttempts: { lt: MAX_ATTEMPTS }, createdAt: { gt: new Date(now.getTime() - MAX_AGE_MS) }, user: { deletedAt: null, OR: [{ banned: false }, { banned: null }], pushBrowsers: { some: {} } } },
    select: { id: true, userId: true, severity: true, title: true, href: true, createdAt: true, user: { select: { role: true, banned: true, twoFactorEnabled: true, alertPreference: { select: { quietFrom: true, quietUntil: true, push: true } }, pushBrowsers: { select: { id: true, sealed: true, createdAt: true } } } } },
    orderBy: { createdAt: "asc" },
    take: limit * 5,
  });
  if (waiting.length === 0) return 0;
  // Same rule as Telegram: no staff login, nobody blocked, nobody the two-step rule shuts out.
  const policy = await getTwoFactorPolicy();
  const off = waiting.filter((n) => !telegramRole(n.user, policy) || sendNow(n.severity, now, n.user.alertPreference, "push") === "skip").map((n) => n.id);
  if (off.length) await prisma.notification.updateMany({ where: { id: { in: off } }, data: { pushAttempts: MAX_ATTEMPTS } });
  const due = waiting.filter((n) => !off.includes(n.id) && sendNow(n.severity, now, n.user.alertPreference, "push") === "send");
  const rows = [...due.filter((n) => n.severity === "critical"), ...due.filter((n) => n.severity !== "critical")].slice(0, limit);
  if (rows.length === 0) return 0;
  const keys = await vapidKeys();
  let sent = 0;
  for (const n of rows) {
    const browsers = n.user.pushBrowsers.filter((b) => b.createdAt <= n.createdAt);
    const href = n.href && n.href.startsWith("/") && !n.href.startsWith("//") ? n.href : "/notifications";
    const message = { title: `${n.severity === "critical" ? "⚠️ " : ""}${oneLine(n.title).slice(0, 120)}`, url: href, tag: n.id };
    let any = browsers.length === 0;
    for (const b of browsers) {
      const stored = openBrowser(b.sealed);
      const outcome: PushOutcome = stored ? await pushTo(stored, message, keys, n.severity === "critical") : "gone";
      if (outcome === "sent") {
        any = true;
        await prisma.pushSubscription.updateMany({ where: { id: b.id }, data: { lastSentAt: new Date(), failures: 0 } });
      } else if (outcome === "gone") {
        await prisma.pushSubscription.deleteMany({ where: { id: b.id } });
      } else {
        await prisma.pushSubscription.updateMany({ where: { id: b.id }, data: { failures: { increment: 1 } } });
        await prisma.pushSubscription.deleteMany({ where: { id: b.id, failures: { gte: MAX_FAILURES } } });
      }
    }
    await prisma.notification.update({ where: { id: n.id }, data: any ? { pushSentAt: new Date() } : { pushAttempts: { increment: 1 } } });
    if (any && browsers.length) sent++;
  }
  return sent;
}
