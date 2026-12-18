import "server-only";
import { notify } from "@/server/notices";
import { staffLang } from "@/lib/tg-lang";
import { loginOver } from "@/lib/staff-access";
import { prisma } from "@/lib/db";
import { audit, type Tx } from "@/lib/audit";
import { FIELD, openField } from "@/lib/field-crypto";
import { ownersOf, sharedKey, storedKey, type PhoneOwner } from "@/lib/phone-match";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { LINK_REQUEST_MINUTES, lockTelegramChat, telegramRole } from "./links";

// Sharing a phone number with the bot (the "Share my phone number" button). Telegram vouches for
// the number: only a contact whose user_id is the sender is accepted, so a person can share only
// their own number. The number must belong to exactly one person in the app.
//
// - Staff without a login (drivers and others): the chat is linked at once. It only receives
//   messages from the office; it can read nothing.
// - Staff whose login works as a PA or Admin: both. Their trips come at once; the schedule and the
//   rest of the office's bot only after they confirm in the app, as below. With a confirmed chat of
//   their own, another one gets nothing until it is confirmed too.
// - People with a login: the share only makes a request. The chat is linked when the person
//   confirms it in the app (Settings → Telegram) with their password, the same proof as a link
//   code, so a SIM swap or a phone number changed by someone else is not enough.
// Every step is audited.

/** Contact shares per chat per hour (in memory; on top of the bot's per-minute limit). */
const SHARES_PER_HOUR = 5;
const shares = new Map<string, number[]>();
function tooMany(chatId: string): boolean {
  const now = Date.now();
  for (const [k, v] of shares) if (now - (v.at(-1) ?? 0) > 3_600_000) shares.delete(k);
  const list = (shares.get(chatId) ?? []).filter((t) => now - t < 3_600_000);
  list.push(now);
  shares.set(chatId, list);
  return list.length > SHARES_PER_HOUR;
}

export type PhoneLinkResult =
  | { ok: true; kind: "driver"; name: string; confirm: boolean }
  | { ok: true; kind: "request" }
  | { ok: false; reason: "not-own" | "unknown" | "several" | "not-allowed" | "too-many" };

/** A waiting request for the person's account, and a bell notice in the app (not forwarded): confirm it there, or ignore it. */
async function askToConfirm(tx: Tx, userId: string, chat: { chatId: string; telegramUserId: string; username: string | null }) {
  const handle = chat.username ? ` (@${chat.username})` : "";
  const expiresAt = new Date(Date.now() + LINK_REQUEST_MINUTES * 60_000);
  await tx.telegramLinkRequest.upsert({ where: { userId }, create: { userId, ...chat, expiresAt }, update: { ...chat, expiresAt } });
  await audit(tx, { actorId: null, action: "telegram.request", entityType: "user", entityId: userId, summary: `A Telegram chat${handle} shared this person's phone number and asked to link` });
  await notify(tx, [userId], {
    kind: "security.telegram_request",
    severity: "info",
    href: "/settings/telegram",
    forward: false,
    say: (t) => ({ title: `${t.messages.security.telegramRequest}${handle}`, body: t.messages.security.telegramRequestBody }),
  });
}

export async function linkByPhone(input: { chatId: string; telegramUserId: string; contactUserId: number | undefined; phone: string; username: string | null }): Promise<PhoneLinkResult> {
  // Only the sender's own number (a forwarded or typed contact has another or no user_id).
  if (input.contactUserId === undefined || String(input.contactUserId) !== input.telegramUserId) return { ok: false, reason: "not-own" };
  if (tooMany(input.chatId)) return { ok: false, reason: "too-many" };
  const key = sharedKey(input.phone);
  if (!key) return { ok: false, reason: "unknown" };

  const [profiles, drivers] = await Promise.all([
    prisma.staffProfile.findMany({ where: { phoneSealed: { not: null }, user: { deletedAt: null } }, select: { userId: true, phoneSealed: true } }),
    prisma.driver.findMany({ where: { active: true, phoneSealed: { not: null } }, select: { id: true, phoneSealed: true } }),
  ]);
  const owners: PhoneOwner<"user" | "driver">[] = [
    ...profiles.map((p) => ({ kind: "user" as const, id: p.userId, phone: openField(p.phoneSealed, FIELD.userPhone) })),
    ...drivers.map((d) => ({ kind: "driver" as const, id: d.id, phone: openField(d.phoneSealed, FIELD.driverPhone) })),
  ];
  const found = ownersOf(input.phone, owners);
  if (found.length === 0) return { ok: false, reason: "unknown" };
  if (found.length > 1) return { ok: false, reason: "several" };
  const owner = found[0];
  const { chatId, telegramUserId, username } = input;
  const handle = username ? ` (@${username})` : "";

  if (owner.kind === "user") {
    const user = await prisma.user.findUnique({ where: { id: owner.id }, select: { id: true, role: true, banned: true, twoFactorEnabled: true, deletedAt: true } });
    if (!user || user.deletedAt || !telegramRole(user, await getTwoFactorPolicy())) return { ok: false, reason: "not-allowed" };
    await prisma.$transaction(async (tx) => {
      // The number is read again under the lock: a phone changed meanwhile makes no request.
      const now = await tx.staffProfile.findUnique({ where: { userId: user.id }, select: { phoneSealed: true } });
      if (storedKey(openField(now?.phoneSealed, FIELD.userPhone)) !== key) return;
      await askToConfirm(tx, user.id, { chatId, telegramUserId, username });
    });
    // The same answer whether or not the request was made: the chat learns nothing about the account.
    return { ok: true, kind: "request" };
  }

  const policy = await getTwoFactorPolicy();
  const linked = await prisma.$transaction(async (tx) => {
    await lockTelegramChat(tx, chatId);
    // Read again under the lock: a number changed or a person who left meanwhile is not linked.
    const driver = await tx.driver.findUnique({ where: { id: owner.id }, select: { id: true, name: true, active: true, phoneSealed: true, user: { select: { id: true, role: true, banned: true, twoFactorEnabled: true, staffAccess: { select: { validUntil: true } }, telegramLink: { select: { chatId: true, telegramUserId: true } } } } } });
    if (!driver?.active || storedKey(openField(driver.phoneSealed, FIELD.driverPhone)) !== key) return null;
    // A login that is blocked or has ended, or may not use Telegram now: nothing is linked.
    if (driver.user && (driver.user.banned || loginOver(driver.user.role === "staff" ? driver.user.staffAccess?.validUntil : null, new Date()) || (driver.user.role !== "staff" && !telegramRole(driver.user, policy)))) return "not-allowed";
    const account = driver.user && driver.user.role !== "staff" ? driver.user : null;
    // Their account's own chat already has everything: it stays as it is.
    if (account?.telegramLink?.chatId === chatId && account.telegramLink.telegramUserId === telegramUserId) return { name: driver.name, confirm: false };
    if (account?.telegramLink) {
      await askToConfirm(tx, account.id, { chatId, telegramUserId, username });
      return "request";
    }
    await tx.driverTelegramLink.deleteMany({ where: { OR: [{ driverId: driver.id }, { chatId }] } });
    await tx.telegramLink.deleteMany({ where: { chatId } });
    await tx.driverTelegramLink.create({ data: { driverId: driver.id, chatId, telegramUserId, username } });
    await audit(tx, { actorId: null, action: "driver.telegram", entityType: "driver", entityId: driver.id, summary: `${driver.name} linked Telegram by sharing their phone number${handle}` });
    if (account) await askToConfirm(tx, account.id, { chatId, telegramUserId, username });
    return { name: driver.name, confirm: account !== null };
  });
  if (linked === "not-allowed") return { ok: false, reason: "not-allowed" };
  if (linked === "request") return { ok: true, kind: "request" };
  return linked ? { ok: true, kind: "driver", ...linked } : { ok: false, reason: "unknown" };
}

/** The staff member (without a login) this chat is linked to, if any. */
export async function linkedDriver(chatId: string, telegramUserId: string) {
  const link = await prisma.driverTelegramLink.findUnique({
    where: { chatId },
    include: { driver: { select: { id: true, name: true, active: true, telegramLanguage: true, user: { select: { locale: true, telegramLanguage: true, deletedAt: true } } } } },
  });
  if (!link || link.telegramUserId !== telegramUserId || !link.driver.active) return null;
  const { user, ...driver } = link.driver;
  return { linkId: link.id, driver, lang: staffLang(driver, user && !user.deletedAt ? user : null) };
}
