import "server-only";
import { createHash } from "node:crypto";
import { request as httpsRequest } from "node:https";
import { alertWords } from "@/i18n/alert-messages";
import { NOW_OR_NEVER, PUSHED, type SentKind } from "@/lib/alerts";
import { prisma } from "@/lib/db";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { heldUntil } from "@/lib/quiet-hours";
import { memberInSitting } from "@/server/parliament";
import { sealSecret } from "@/lib/secret-box";
import { encryptPayload, newVapidKeys, pushHostAllowed, vapidAuthorization, type BrowserKeys, type VapidKeys } from "@/lib/web-push";
import { appUrl } from "@/server/alert-send";
import { guardedLookup } from "@/server/maps-link";
import { getSecret, getSetting } from "@/server/system-settings";

// Web push: a second way for "file not moving", "last date near" and "left yet?" (REBUILD.md 7),
// because a Telegram account may stop working on some phones. A locked phone shows it to anybody, so
// it says no name, place or time (15a): only that something waits, and a tap opens ഇന്ന്.

export const MAX_BROWSERS = 5;
const TIMEOUT_MS = 10_000;
const MAX_TRIES = 3;
/** A browser that failed this many times in a row is forgotten (it is asked again when turned on). */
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

/** "down": the push service could not be reached or has trouble; not this browser's fault.
 * "slow": no answer in time; it may have arrived, so the try counts. */
export type PushOutcome = "sent" | "gone" | "failed" | "down" | "slow";

/** Sends one message to one browser. 404/410: the browser dropped it, so it is forgotten. */
export async function pushTo(b: StoredBrowser, message: { title: string; url: string; tag: string }, keys: VapidKeys, urgent: boolean): Promise<PushOutcome> {
  let url: URL;
  let body: Buffer;
  try {
    url = new URL(b.endpoint);
    body = encryptPayload(b, JSON.stringify(message));
  } catch {
    return "failed";
  }
  try {
    const status = await post(url, { authorization: vapidAuthorization(url, keys, appUrl()), "content-encoding": "aes128gcm", "content-type": "application/octet-stream", ttl: String(urgent ? 3600 : 24 * 3600), urgency: urgent ? "high" : "normal" }, body);
    if (status === 404 || status === 410) return "gone";
    if (status >= 200 && status < 300) return "sent";
    return status === 429 || status >= 500 ? "down" : "failed";
  } catch (err) {
    const why = err instanceof Error ? err.message : String(err);
    console.error("Phone alert not sent:", url.hostname, why);
    return why === "timeout" ? "slow" : "down";
  }
}

/** Worker job: the alerts that go to browsers too. Returns how many went out. */
export async function pushAlerts(now = new Date()): Promise<number> {
  const rows = await prisma.alertDelivery.findMany({
    where: { pushedAt: null, pushTries: { lt: MAX_TRIES }, sendFrom: { lte: now }, user: { active: true, pushBrowsers: { some: {} } }, alert: { state: "open", kind: { in: [...PUSHED] }, sendFrom: { lte: now }, expiresAt: { gt: now } } },
    select: { id: true, pushTries: true, createdAt: true, alert: { select: { id: true, kind: true } }, user: { select: { alertLabel: true, locale: true, quietFrom: true, quietUntil: true, pushBrowsers: { select: { id: true, sealed: true } } } } },
    orderBy: { sendFrom: "asc" },
    take: 100,
  });
  // In the house with the messages off: those to the member wait until the sitting is over.
  const sitting = rows.some((r) => r.user?.alertLabel === "executive") && (await memberInSitting(prisma, now));
  const due = rows.filter((r) => !(sitting && r.user?.alertLabel === "executive") && (NOW_OR_NEVER.has(r.alert.kind) || !heldUntil(now, r.user)));
  if (!due.length) return 0;
  const keys = await vapidKeys();
  let sent = 0;
  // A push service in trouble is left alone until the next run.
  const down = new Set<string>();
  for (const r of due) {
    // Claimed first; a failed try is given back below.
    const { count } = await prisma.alertDelivery.updateMany({ where: { id: r.id, pushedAt: null, pushTries: r.pushTries }, data: { pushedAt: new Date(), pushTries: { increment: 1 } } });
    if (!count) continue;
    const urgent = NOW_OR_NEVER.has(r.alert.kind);
    const title = alertWords(r.user!.locale === "en" ? "en" : "ml").push[r.alert.kind as Extract<SentKind, "fileStuck" | "lastDate" | "leftYet" | "arrivedYet" | "overYet" | "runningLate" | "journeyNow" | "landedYet">];
    let any = false;
    let waits = false;
    for (const b of r.user!.pushBrowsers) {
      const stored = openBrowser(b.sealed);
      const host = stored ? new URL(stored.endpoint).hostname : "";
      const outcome: PushOutcome = down.has(host) ? "down" : stored ? await pushTo(stored, { title, url: "/?tab=answers", tag: r.alert.id }, keys, urgent) : "gone";
      if (outcome === "sent") {
        any = true;
        await prisma.pushSubscription.updateMany({ where: { id: b.id }, data: { lastSentAt: new Date(), failures: 0 } });
      } else if (outcome === "down") {
        waits = true;
        down.add(host);
      } else if (outcome === "slow") {
        down.add(host);
      } else if (outcome === "gone") {
        await prisma.pushSubscription.deleteMany({ where: { id: b.id } });
      } else {
        await prisma.pushSubscription.updateMany({ where: { id: b.id }, data: { failures: { increment: 1 } } });
        await prisma.pushSubscription.deleteMany({ where: { id: b.id, failures: { gte: MAX_FAILURES } } });
      }
    }
    if (any) sent++;
    else await prisma.alertDelivery.updateMany({ where: { id: r.id }, data: { pushedAt: null, ...(waits ? { pushTries: { decrement: 1 } } : {}) } });
  }
  return sent;
}
