import "server-only";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { chatGone, telegramCall } from "./api";
import { telegramRole } from "./links";

// Forwards in-app notifications to the person's linked Telegram chat (the "outbox"). Only the
// title and a link into the app are sent: details stay behind the sign-in. Notifications older
// than a day, or created before the chat was linked, are not forwarded.

const MAX_ATTEMPTS = 5;
const MAX_AGE_MS = 24 * 3600_000;

export function appUrl(): string {
  return (process.env.BETTER_AUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

/** Sends up to `limit` waiting notifications. Returns how many were sent. */
export async function forwardNotifications(token: string, limit = 20): Promise<number> {
  const rows = await prisma.notification.findMany({
    where: {
      telegramSentAt: null,
      telegramAttempts: { lt: MAX_ATTEMPTS },
      createdAt: { gt: new Date(Date.now() - MAX_AGE_MS) },
      user: { banned: { not: true }, telegramLink: { isNot: null } },
    },
    include: { user: { select: { role: true, banned: true, twoFactorEnabled: true, telegramLink: { select: { id: true, chatId: true, linkedAt: true } } } } },
    orderBy: { createdAt: "asc" },
    take: limit,
  });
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
    const text = `${n.severity === "critical" ? "⚠️ " : "🔔 "}${n.title}\n${appUrl()}${href}`;
    try {
      await telegramCall("sendMessage", { chat_id: link.chatId, text, link_preview_options: { is_disabled: true } }, { token });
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
