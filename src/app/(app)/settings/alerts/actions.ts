"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { authorize } from "@/lib/authz";
import { errorState, type FormState } from "@/lib/forms";
import { minuteOf } from "@/lib/quiet-hours";
import { browserLabel, pushHostAllowed } from "@/lib/web-push";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";
import { MAX_BROWSERS, endpointHash, sealBrowser, vapidKeys } from "@/server/push";
import { notify } from "@/server/notices";

// Settings → Alerts: each person's own choices only (every role but staff logins). Nothing here
// touches another account, so the id is always the signed-in person's.

const MAX_QUIET_MIN = 12 * 60;

export async function saveAlertChoices(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize();
    const t = (await getDictionary()).account.alerts;
    const quiet = formData.get("quiet") === "on";
    const from = minuteOf(String(formData.get("from") ?? ""));
    const until = minuteOf(String(formData.get("until") ?? ""));
    if (quiet) {
      if (from === null || until === null) return { error: t.same, fieldErrors: { from: t.same } };
      if (from === until) return { error: t.same, fieldErrors: { until: t.same } };
      if ((until - from + 1440) % 1440 > MAX_QUIET_MIN) return { error: t.tooLong, fieldErrors: { until: t.tooLong } };
    }
    const data = { quietFrom: quiet ? from : null, quietUntil: quiet ? until : null, telegram: formData.get("telegram") === "on", push: formData.get("push") === "on" };
    await prisma.$transaction(async (tx) => {
      await tx.alertPreference.upsert({ where: { userId: user.id }, create: { userId: user.id, ...data }, update: data });
      await audit(tx, { actorId: user.id, action: "alerts.choices", entityType: "user", entityId: user.id, summary: `Alert choices: quiet ${quiet ? `${formData.get("from")}–${formData.get("until")}` : "off"}, Telegram ${data.telegram ? "on" : "off"}, push ${data.push ? "on" : "off"}` });
    });
    revalidatePath("/settings/alerts");
    return { ok: true, message: t.saved };
  } catch (err) {
    return errorState(err);
  }
}

/** The public key a browser needs to subscribe. Not a secret. */
export async function pushPublicKey(): Promise<string | null> {
  try {
    await authorize();
    return (await vapidKeys()).publicKey;
  } catch {
    return null;
  }
}

const b64u = (min: number, max: number) => z.string().min(min).max(max).regex(/^[A-Za-z0-9_-]+={0,2}$/);
const BrowserSchema = z.object({ endpoint: z.string().max(2000).refine(pushHostAllowed), keys: z.object({ p256dh: b64u(80, 100), auth: b64u(16, 30) }) });

/** This browser asked for alerts: stored sealed, once (the same endpoint again changes nothing). */
export async function savePushBrowser(subscription: unknown): Promise<{ ok: boolean; error?: string }> {
  try {
    const user = await authorize();
    const t = (await getDictionary()).account.alerts;
    const parsed = BrowserSchema.safeParse(subscription);
    if (!parsed.success) return { ok: false, error: t.failed };
    const { endpoint, keys } = parsed.data;
    const hash = endpointHash(endpoint);
    const label = browserLabel((await headers()).get("user-agent") ?? "");
    const r = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`push:${user.id}`}, 0))`;
      const same = await tx.pushSubscription.findUnique({ where: { endpointHash: hash }, select: { userId: true } });
      // A browser belongs to the last person who turned it on (a shared computer).
      if (same && same.userId === user.id) return "same";
      if ((await tx.pushSubscription.count({ where: { userId: user.id } })) >= MAX_BROWSERS) return "full";
      if (same) await tx.pushSubscription.delete({ where: { endpointHash: hash } });
      await tx.pushSubscription.create({ data: { userId: user.id, endpointHash: hash, sealed: sealBrowser({ endpoint, ...keys }), label } });
      await audit(tx, { actorId: user.id, action: "push.on", entityType: "user", entityId: user.id, summary: `Phone alerts turned on (${label})` });
      return "new";
    });
    if (r === "full") return { ok: false, error: fmt(t.tooMany, { n: MAX_BROWSERS }) };
    revalidatePath("/settings/alerts");
    return { ok: true };
  } catch (err) {
    return { ok: false, error: errorState(err).error };
  }
}

/** Stop alerts on one of one's own browsers (by its row, or by the endpoint of this browser). */
export async function removePushBrowser(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize();
    const id = z.uuid().safeParse(formData.get("id"));
    const endpoint = String(formData.get("endpoint") ?? "");
    const where = id.success ? { id: id.data, userId: user.id } : endpoint ? { endpointHash: endpointHash(endpoint), userId: user.id } : null;
    if (!where) return { ok: true };
    await prisma.$transaction(async (tx) => {
      const gone = await tx.pushSubscription.deleteMany({ where });
      if (gone.count) await audit(tx, { actorId: user.id, action: "push.off", entityType: "user", entityId: user.id, summary: "Phone alerts turned off for a browser" });
    });
    revalidatePath("/settings/alerts");
    return { ok: true };
  } catch (err) {
    return errorState(err);
  }
}

/** A test alert to oneself: through the bell, so it goes the same way as every other alert. Once a minute. */
export async function sendTestAlert(): Promise<FormState> {
  try {
    const user = await authorize();
    const t = (await getDictionary()).account.alerts;
    const recent = await prisma.notification.count({ where: { userId: user.id, kind: "push.test", createdAt: { gt: new Date(Date.now() - 60_000) } } });
    if (recent === 0) await notify(prisma, [user.id], { kind: "push.test", severity: "info", href: "/settings/alerts", say: (d) => ({ title: d.account.alerts.testTitle, body: "" }) });
    return { ok: true, message: t.testSent };
  } catch (err) {
    return errorState(err);
  }
}
