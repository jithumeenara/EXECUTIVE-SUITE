"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { verifyPassword } from "better-auth/crypto";
import QRCode from "qrcode";
import { z } from "zod";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { CLEAR_AFTER } from "@/lib/chat-clear";
import { minuteOf } from "@/lib/quiet-hours";
import { browserLabel, isPushKey, pushHostAllowed } from "@/lib/web-push";
import { audit } from "@/server/audit";
import { guarded } from "@/server/guarded";
import { MAX_BROWSERS, endpointHash, sealBrowser, vapidKeys } from "@/server/push";
import { clientAddress, lockedUntil, oneTryAtATime, recordFailedSignIn } from "@/server/sign-in-guard";
import { dropLink, newLinkCode } from "@/server/telegram/links";
import { botName, sendTest } from "@/server/telegram/settings";

// One's own Telegram chat, quiet hours and phone alerts. Any login, and only for itself: the id
// always comes from the session, never from the form.

export type LinkState = { result: ActionResult; url?: string; qr?: string } | null;

/** The password again, then a one-time address that opens the bot and links that chat. */
export async function startLink(_: LinkState, form: FormData): Promise<LinkState> {
  let made: { url: string; qr: string } | undefined;
  const result = await guarded(async () => {
    const user = await authorize();
    const password = form.get("password");
    if (typeof password !== "string" || !password || password.length > 128) return refuse("wrongPassword", ["password"]);
    const bot = await botName();
    if (!bot) return refuse("telegramOff");
    // Wrong passwords count like wrong sign-ins.
    const address = clientAddress(await headers());
    const bad = await oneTryAtATime(user.username, async () => {
      if (await lockedUntil(user.username, address)) return refuse("locked");
      const account = await prisma.account.findFirst({ where: { userId: user.id, providerId: "credential" }, select: { password: true } });
      if (account?.password && (await verifyPassword({ hash: account.password, password }))) return null;
      await recordFailedSignIn(user.username, address);
      return refuse("wrongPassword", ["password"]);
    });
    if (bad) return bad;
    const url = `https://t.me/${bot}?start=${await newLinkCode(user.id)}`;
    made = { url, qr: await QRCode.toDataURL(url, { margin: 1, width: 220 }) };
    return done();
  });
  return { result, ...made };
}

export async function endLink(): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    await prisma.$transaction((tx) => dropLink(tx, { userId: user.id }, actorOf(user), "app", "by the person"));
    return done("telegramEnded");
  });
  revalidatePath("/settings/telegram");
  return r;
}

export async function testTelegram(): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const sent = await sendTest(user.id);
    return sent === "sent" ? done("testSent") : refuse(sent === "wait" ? "testWait" : sent === "noLink" ? "telegramOff" : sent === "refused" ? "telegramRefused" : "failed");
  });
  revalidatePath("/settings/telegram");
  return r;
}

const Clear = z.object({ after: z.enum(CLEAR_AFTER), was: z.enum(CLEAR_AFTER), personId: z.uuid().optional() });

/** When a Telegram chat is cleared: one's own, or that of somebody of the list without a login. */
export async function saveClear(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const p = Clear.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid");
    const { after, was, personId } = p.data;
    const result = await prisma.$transaction(async (tx) => {
      const who = personId ? { personId } : { userId: user.id };
      const link = await tx.telegramLink.findUnique({ where: who, select: { id: true, clearAfter: true, person: { select: { name: true } } } });
      if (!link) return refuse("telegramOff");
      if (link.clearAfter === after) return done("saved");
      // Changed by somebody else since the page was shown.
      const { count } = await tx.telegramLink.updateMany({ where: { id: link.id, clearAfter: was }, data: { clearAfter: after } });
      if (!count) return refuse("stale");
      await audit(tx, actorOf(user), "app", { action: "telegram.clear", entityType: personId ? "person" : "user", entityId: personId ?? user.id, summary: `${link.person?.name ?? user.name}: Telegram chat cleared: ${after}`, before: { clearAfter: was }, after: { clearAfter: after } });
      return done("saved");
    });
    revalidatePath("/settings", "layout");
    return result;
  });
}

const Quiet = z.object({ from: z.string().max(5), until: z.string().max(5) });

/** Both times, or both empty for none. */
export async function saveQuiet(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const p = Quiet.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid");
    const none = !p.data.from && !p.data.until;
    const quietFrom = none ? null : minuteOf(p.data.from);
    const quietUntil = none ? null : minuteOf(p.data.until);
    if (!none && (quietFrom === null || quietUntil === null || quietFrom === quietUntil)) return refuse("quietWrong", ["from", "until"]);
    await prisma.$transaction(async (tx) => {
      const [cur] = await tx.$queryRaw<{ quietFrom: number | null; quietUntil: number | null }[]>`SELECT "quietFrom", "quietUntil" FROM "user" WHERE "id" = ${user.id} FOR UPDATE`;
      if (!cur || (cur.quietFrom === quietFrom && cur.quietUntil === quietUntil)) return;
      await tx.user.update({ where: { id: user.id }, data: { quietFrom, quietUntil } });
      await audit(tx, actorOf(user), "app", { action: "alerts.quiet", entityType: "user", entityId: user.id, summary: `${user.name}: quiet hours changed`, before: cur, after: { quietFrom, quietUntil } });
    });
    return done("saved");
  });
  if (r.ok) revalidatePath("/settings/telegram");
  return r;
}

/** The office's public key for phone alerts; made once. */
export async function pushKey(): Promise<string | null> {
  try {
    await authorize();
    return (await vapidKeys()).publicKey;
  } catch {
    return null;
  }
}

const b64 = z.string().max(120).regex(/^[A-Za-z0-9_-]+={0,2}$/);
const Browser = z.object({ endpoint: z.string().max(2000).refine(pushHostAllowed), p256dh: b64.refine(isPushKey), auth: b64.refine((k) => Buffer.from(k, "base64url").length === 16) });

export async function addBrowser(input: { endpoint: string; p256dh: string; auth: string }): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const p = Browser.safeParse(input);
    if (!p.success) return refuse("pushFailed");
    const label = browserLabel((await headers()).get("user-agent") ?? "").slice(0, 60);
    const data = { userId: user.id, sealed: sealBrowser(p.data), label, failures: 0 };
    return prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "user" WHERE "id" = ${user.id} FOR UPDATE`;
      const hash = endpointHash(p.data.endpoint);
      if ((await tx.pushSubscription.count({ where: { userId: user.id, endpointHash: { not: hash } } })) >= MAX_BROWSERS) return refuse("pushTooMany");
      // The same browser used by another login before: it belongs to whoever is signed in now.
      const created = !(await tx.pushSubscription.findUnique({ where: { endpointHash: hash }, select: { id: true } }));
      await tx.pushSubscription.upsert({ where: { endpointHash: hash }, create: { endpointHash: hash, ...data }, update: data });
      if (created) await audit(tx, actorOf(user), "app", { action: "alerts.browser.add", entityType: "user", entityId: user.id, summary: `${user.name}: phone alerts on (${label})` });
      return done("pushOn");
    });
  });
  revalidatePath("/settings/telegram");
  return r;
}

export async function removeBrowser(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = z.uuid().safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    await prisma.$transaction(async (tx) => {
      // Only one's own.
      const { count } = await tx.pushSubscription.deleteMany({ where: { id: id.data, userId: user.id } });
      if (count) await audit(tx, actorOf(user), "app", { action: "alerts.browser.remove", entityType: "user", entityId: user.id, summary: `${user.name}: phone alerts off on one browser` });
    });
    return done("saved");
  });
  revalidatePath("/settings/telegram");
  return r;
}
