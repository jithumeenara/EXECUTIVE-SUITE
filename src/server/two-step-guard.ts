import "server-only";
import { alertWords } from "@/i18n/alert-messages";
import { prisma } from "@/lib/db";
import { appAudit } from "@/server/audit";
import { botToken, telegramCall } from "@/server/telegram/api";

// After 10 wrong codes the sign-in library locks the second step for 15 minutes. Whoever got that far
// knew the password: it goes into the history, on the person's Security page, and to their own
// Telegram chat when one is linked (security review 25 Dec 2026, M1).

const LOCK_MS = 15 * 60_000;

/** Called after a refused code: notes each lock once. */
export async function noteCodeLock(now = new Date()): Promise<void> {
  const locked = await prisma.twoFactor.findMany({ where: { lockedUntil: { gt: now } }, select: { id: true, userId: true, lockedUntil: true } });
  for (const l of locked) {
    const since = new Date(l.lockedUntil!.getTime() - LOCK_MS - 1000);
    const told = await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "two_factor" WHERE "id" = ${l.id} FOR UPDATE`;
      if (await tx.auditLog.findFirst({ where: { action: "login.code_locked", entityId: l.userId, createdAt: { gte: since } }, select: { id: true } })) return null;
      const u = await tx.user.findUnique({ where: { id: l.userId }, select: { name: true, locale: true, telegramLink: { select: { chatId: true } } } });
      if (!u) return null;
      await appAudit(tx, { action: "login.code_locked", entityType: "user", entityId: l.userId, summary: `${u.name}: right password, then 10 wrong codes; sign-in locked for 15 minutes` });
      return u;
    });
    const chat = told?.telegramLink?.chatId;
    const token = chat ? await botToken() : null;
    if (chat && token) await telegramCall("sendMessage", { chat_id: chat, text: alertWords(told.locale === "ml" ? "ml" : "en").bot.codeLocked }, { token, timeoutMs: 4000 }).catch(() => undefined);
  }
}

/** When somebody last guessed codes for this login with the right password, unless it was changed since. */
export async function guessedSince(userId: string): Promise<Date | null> {
  const last = await prisma.auditLog.findFirst({ where: { entityId: userId, action: { in: ["login.code_locked", "password.self"] } }, orderBy: { createdAt: "desc" }, select: { action: true, createdAt: true } });
  return last?.action === "login.code_locked" ? last.createdAt : null;
}
