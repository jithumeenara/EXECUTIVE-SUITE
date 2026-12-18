import "server-only";
import { oneLine } from "@/lib/schedule-alerts";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { chatGone, telegramCall } from "./api";
import { telegramRole } from "./links";
import { sendNow } from "@/lib/quiet-hours";
import { b, esc } from "@/lib/tg-html";
import { accountLang, say } from "@/lib/tg-lang";
import { dictionaryFor } from "@/i18n/server";

// Forwards in-app notifications to the person's linked Telegram chat (the "outbox"). Only the
// title and a link into the app are sent: details stay behind the sign-in. Notifications older
// than a day, or created before the chat was linked, are not forwarded.

export const MAX_ATTEMPTS = 5;
export const MAX_AGE_MS = 24 * 3600_000;

export function appUrl(): string {
  return (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

/** At most this many messages to one person per run, so one busy account cannot hold up the others. */
const PER_PERSON = 3;

/**
 * Sends up to `limit` waiting notifications: critical ones first, then oldest first, and at most
 * PER_PERSON per person in one run. Returns how many were sent.
 */
export async function forwardNotifications(token: string, limit = 20): Promise<number> {
  const waiting = await prisma.notification.findMany({
    where: {
      telegramSentAt: null,
      telegramAttempts: { lt: MAX_ATTEMPTS },
      createdAt: { gt: new Date(Date.now() - MAX_AGE_MS) },
      user: { OR: [{ banned: false }, { banned: null }], telegramLink: { isNot: null } },
    },
    include: { user: { select: { locale: true, telegramLanguage: true, role: true, banned: true, twoFactorEnabled: true, telegramLink: { select: { id: true, chatId: true, linkedAt: true } }, alertPreference: { select: { quietFrom: true, quietUntil: true, telegram: true } } } } },
    orderBy: { createdAt: "asc" },
    take: limit * 10,
  });
  // The person's own choice (Settings → Alerts): quiet hours hold ordinary alerts until they end,
  // Telegram turned off gets urgent ones only. Urgent alerts always go at once.
  const now = new Date();
  const off = waiting.filter((n) => sendNow(n.severity, now, n.user.alertPreference, "telegram") === "skip").map((n) => n.id);
  if (off.length) await prisma.notification.updateMany({ where: { id: { in: off } }, data: { telegramAttempts: MAX_ATTEMPTS } });
  const due = waiting.filter((n) => sendNow(n.severity, now, n.user.alertPreference, "telegram") === "send");
  const perPerson = new Map<string, number>();
  const rows = [...due.filter((n) => n.severity === "critical"), ...due.filter((n) => n.severity !== "critical")]
    .filter((n) => {
      const count = perPerson.get(n.userId) ?? 0;
      perPerson.set(n.userId, count + 1);
      return count < PER_PERSON;
    })
    .slice(0, limit);
  let sent = 0;
  const policy = rows.length > 0 ? await getTwoFactorPolicy() : null;
  for (const n of rows) {
    const link = n.user.telegramLink;
    // Not forwarded while the account may not use Telegram (e.g. two-step required but not set up).
    if (!link || n.createdAt < link.linkedAt || !telegramRole(n.user, policy!)) {
      await prisma.notification.update({ where: { id: n.id }, data: { telegramAttempts: MAX_ATTEMPTS } });
      continue;
    }
    const href = n.href && n.href.startsWith("/") ? n.href : "/notifications";
    // The title as one escaped line in bold, so a title cannot fake extra lines, links or formatting.
    // The link is a button in the person's language; Telegram takes only https addresses there.
    const url = `${appUrl()}${href}`;
    const head = `${n.severity === "critical" ? "⚠️" : "🔔"} ${b(oneLine(n.title).slice(0, 300))}`;
    const lang = accountLang(n.user);
    const open = say(lang)(dictionaryFor("ml").messages.telegram.open, dictionaryFor("en").messages.telegram.open);
    const button = url.startsWith("https://") ? { reply_markup: { inline_keyboard: [[{ text: open, url }]] } } : null;
    const text = button ? head : `${head}\n${esc(url)}`;
    try {
      await telegramCall("sendMessage", { chat_id: link.chatId, text, ...button, link_preview_options: { is_disabled: true } }, { token });
      await prisma.notification.update({ where: { id: n.id }, data: { telegramSentAt: new Date() } });
      sent++;
    } catch (err) {
      if (chatGone(err)) {
        // The person blocked the bot or the chat is gone: stop sending there.
        await prisma.$transaction(async (tx) => {
          await tx.telegramLink.deleteMany({ where: { id: link.id } });
          await audit(tx, { actorId: null, action: "telegram.unlink", entityType: "user", entityId: n.userId, summary: "Telegram unlinked automatically: the chat no longer accepts messages" });
        });
      }
      await prisma.notification.update({ where: { id: n.id }, data: { telegramAttempts: { increment: 1 } } });
      console.error("Telegram forward failed:", err instanceof Error ? err.message : err);
    }
  }
  return sent;
}
