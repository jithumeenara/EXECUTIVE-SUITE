import "server-only";
import { createHash, randomBytes } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { isOver } from "@/lib/people";
import { ownersOf, sharedKey, storedKey } from "@/lib/phone-match";
import { audit, type Actor, type Channel } from "@/server/audit";

// Which Telegram chat belongs to whom.
// - A login: a one-time code made in the app after the password is typed again (10 minutes, kept as
//   SHA-256). A phone number is not enough for somebody with a login.
// - Somebody without a login (driver, gunman …): shares the phone number with the bot's button.
//   Telegram vouches for it (the contact's user_id is the sender's), and it must match exactly one
//   person who is switched on. Their chat only gets the alerts sent to them.
// A chat has one owner. Every change is written to the history, without the number.

type Tx = Prisma.TransactionClient;
export const CODE_MINUTES = 10;

export interface Chat {
  chatId: string;
  telegramUserId: string;
  username: string | null;
}

export const lockChat = (tx: Tx, chatId: string) => tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`telegram-chat:${chatId}`}, 0))`;
const hash = (code: string) => createHash("sha256").update(code).digest("hex");
const handle = (c: Chat) => (c.username ? ` (@${c.username})` : "");

/** A new code for this login; an older one stops working. */
export async function newLinkCode(userId: string): Promise<string> {
  const code = randomBytes(24).toString("base64url");
  const data = { codeHash: hash(code), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000), createdAt: new Date() };
  await prisma.telegramCode.upsert({ where: { userId }, create: { userId, ...data }, update: data });
  return code;
}

/** Links the chat to the login the code was made for; the code works once. */
export async function linkByCode(code: string, chat: Chat): Promise<{ name: string; locale: string } | "taken" | null> {
  if (!/^[A-Za-z0-9_-]{32}$/.test(code)) return null;
  return prisma.$transaction(async (tx) => {
    await lockChat(tx, chat.chatId);
    const row = await tx.telegramCode.findUnique({ where: { codeHash: hash(code) }, select: { userId: true } });
    if (!row) return null;
    // Somebody else's chat is never taken over silently: they send /stop there first. One's own
    // earlier link as a person of the list gives way, and so does a link that no longer counts.
    const old = await tx.telegramLink.findUnique({ where: { chatId: chat.chatId }, select: { userId: true, user: { select: { active: true } }, person: { select: { active: true, userId: true } } } });
    if (old && old.userId !== row.userId && (old.user?.active || (old.person?.active && !old.person.userId))) return "taken";
    // Taken away first: only one use can delete it.
    const { count } = await tx.telegramCode.deleteMany({ where: { codeHash: hash(code), expiresAt: { gt: new Date() } } });
    if (!count) return null;
    const user = await tx.user.findUnique({ where: { id: row.userId }, select: { id: true, name: true, locale: true, active: true } });
    if (!user?.active) return null;
    const before = await tx.telegramLink.findUnique({ where: { userId: user.id }, select: { clearAfter: true } });
    await tx.telegramLink.deleteMany({ where: { OR: [{ userId: user.id }, { chatId: chat.chatId }] } });
    await tx.telegramLink.create({ data: { userId: user.id, clearAfter: before?.clearAfter ?? "never", ...chat } });
    await audit(tx, { kind: "user", id: user.id, name: user.name }, "telegram", { action: "telegram.link", entityType: "user", entityId: user.id, summary: `${user.name}: Telegram linked${handle(chat)}` });
    return { name: user.name, locale: user.locale };
  });
}

export type PhoneLink = { ok: true; name: string } | { ok: false; why: "unknown" | "useApp" };

export async function linkByPhone(phone: string, chat: Chat): Promise<PhoneLink> {
  const key = sharedKey(phone);
  if (!key) return { ok: false, why: "unknown" };
  const people = await prisma.person.findMany({ where: { active: true, phoneSealed: { not: null } }, select: { id: true, phoneSealed: true } });
  const found = ownersOf(phone, people.map((p) => ({ kind: "person", id: p.id, phone: openField(p.phoneSealed, FIELD.personPhone) })));
  // Nobody, or the same number on two people: the bot does not say which.
  if (found.length !== 1) return { ok: false, why: "unknown" };
  return prisma.$transaction(async (tx): Promise<PhoneLink> => {
    await lockChat(tx, chat.chatId);
    await tx.$queryRaw`SELECT "id" FROM "people" WHERE "id" = ${found[0].id}::uuid FOR SHARE`;
    // Read again under the lock: a number changed meanwhile is not linked.
    const p = await tx.person.findUnique({ where: { id: found[0].id }, select: { id: true, name: true, active: true, userId: true, phoneSealed: true } });
    if (!p?.active || storedKey(openField(p.phoneSealed, FIELD.personPhone)) !== key) return { ok: false, why: "unknown" };
    if (p.userId) return { ok: false, why: "useApp" };
    // A chat that belongs to a login keeps it: that link needed the password.
    if (await tx.telegramLink.findFirst({ where: { chatId: chat.chatId, userId: { not: null } }, select: { id: true } })) return { ok: false, why: "useApp" };
    const before = await tx.telegramLink.findUnique({ where: { personId: p.id }, select: { clearAfter: true } });
    await tx.telegramLink.deleteMany({ where: { OR: [{ personId: p.id }, { chatId: chat.chatId }] } });
    await tx.telegramLink.create({ data: { personId: p.id, clearAfter: before?.clearAfter ?? "never", ...chat } });
    await audit(tx, { kind: "staff", id: p.id, name: p.name }, "telegram", { action: "telegram.link", entityType: "person", entityId: p.id, summary: `${p.name}: Telegram linked${handle(chat)}` });
    return { ok: true, name: p.name };
  });
}

/** Ends a link, and a code still waiting. Used on switch-off, a new password, a changed phone and "/stop". */
export async function dropLink(tx: Tx, who: { userId: string } | { personId: string }, by: Actor, via: Channel, why: string): Promise<boolean> {
  if ("userId" in who) await tx.telegramCode.deleteMany({ where: { userId: who.userId } });
  const link = await tx.telegramLink.findFirst({ where: who, select: { id: true, chatId: true, user: { select: { name: true } }, person: { select: { name: true } } } });
  if (!link) return false;
  await tx.telegramLink.delete({ where: { id: link.id } });
  await tx.alertQuestion.deleteMany({ where: { chatId: link.chatId } });
  await tx.telegramMessage.deleteMany({ where: { chatId: link.chatId } });
  await audit(tx, by, via, { action: "telegram.unlink", entityType: "userId" in who ? "user" : "person", entityId: "userId" in who ? who.userId : who.personId, summary: `${link.user?.name ?? link.person?.name ?? ""}: Telegram link ended (${why})` });
  return true;
}

/** Whose chat this is; null when nobody's, switched off, or another Telegram account wrote in it. */
export async function ownerOf(chatId: string, telegramUserId: string) {
  const link = await prisma.telegramLink.findUnique({
    where: { chatId },
    include: { user: { select: { id: true, name: true, locale: true, alertLabel: true, active: true, untilDay: true } }, person: { select: { id: true, name: true, locale: true, active: true, userId: true } } },
  });
  if (!link || link.telegramUserId !== telegramUserId) return null;
  // A temporary login ends with its last day, even when the worker has not switched it off yet.
  if (link.user ? !link.user.active || isOver(link.user.untilDay) : !link.person?.active || !!link.person.userId) return null;
  return link;
}
export type Owner = NonNullable<Awaited<ReturnType<typeof ownerOf>>>;
