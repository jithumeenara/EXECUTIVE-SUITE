import "server-only";
import { ASKS } from "@/lib/alerts";
import { asksOffice } from "@/lib/journey-due";
import { clearNow, GONE_AFTER, isClearAfter, type ClearAfter } from "@/lib/chat-clear";
import { prisma } from "@/lib/db";
import { factsOf } from "@/server/alerts";
import { chatGone, telegramCall, telegramDown, telegramSlow } from "./api";

// Clearing a chat, as chosen on the person's page (owner, 26 Dec 2026). Alerts go once they are
// answered or over; what else is written there (the schedule, "Thank you", what the person typed) is
// remembered by its number only, never by its words, and only for a chat that is cleared.

/** Remembers messages of a chat that is cleared; nothing at all for the others. */
export async function rememberMessage(chatId: string, ...messageIds: number[]): Promise<void> {
  if (!(await prisma.telegramLink.count({ where: { chatId, clearAfter: { not: "never" } } }))) return;
  await prisma.telegramMessage.createMany({ data: messageIds.map((messageId) => ({ chatId, messageId })), skipDuplicates: true });
}

/** A message of the bot that is not an alert. */
export async function writeTo(token: string, chatId: string, text: string, markup?: unknown): Promise<number> {
  const { message_id } = await telegramCall<{ message_id: number }>("sendMessage", { chat_id: chatId, text, ...(markup ? { reply_markup: markup } : {}), link_preview_options: { is_disabled: true } }, { token });
  // The message is out: a trouble here must not make it look unsent.
  await rememberMessage(chatId, message_id).catch((err) => console.error("Message not remembered:", err instanceof Error ? err.message : err));
  return message_id;
}

const MAX_AT_ONCE = 100;

/** Worker: takes away what may go. Returns how many messages. */
export async function clearChats(token: string, now: Date): Promise<number> {
  const young = new Date(now.getTime() - GONE_AFTER);
  await prisma.telegramMessage.deleteMany({ where: { at: { lte: young } } });
  const links = await prisma.telegramLink.findMany({ where: { clearAfter: { not: "never" }, refusedAt: null }, select: { chatId: true, userId: true, personId: true, clearAfter: true } });
  if (!links.length) return 0;
  const ends = (await prisma.programme.findMany({ where: { endsAt: { gt: young, lte: now }, status: { notIn: ["cancelled", "postponed"] }, OR: [{ invitation: null }, { invitation: "accepted" }] }, select: { endsAt: true } })).map((p) => p.endsAt);
  let gone = 0;
  for (const l of links) {
    const choice: ClearAfter = isClearAfter(l.clearAfter) ? l.clearAfter : "never";
    const sent = await prisma.alertDelivery.findMany({ where: { chatId: l.chatId, messageId: { not: null }, sentAt: { gt: young }, ...(l.userId ? { userId: l.userId } : { personId: l.personId }) }, select: { messageId: true, sentAt: true, askedAt: true, alert: { select: { kind: true, state: true, facts: true, expiresAt: true } } } });
    // One message may carry many alerts (the morning list): it goes when the last of them is over.
    const alerts = new Map<number, { at: Date; open: boolean }>();
    for (const d of sent) {
      const asks = ASKS.has(d.alert.kind) && (d.alert.kind !== "journey" || asksOffice(factsOf(d.alert.facts)));
      const at = d.askedAt ?? d.sentAt!;
      const old = alerts.get(d.messageId!);
      alerts.set(d.messageId!, { at: old && old.at < at ? old.at : at, open: !!old?.open || (asks && d.alert.state === "open" && d.alert.expiresAt > now) });
    }
    const other = await prisma.telegramMessage.findMany({ where: { chatId: l.chatId }, select: { messageId: true, at: true } });
    const ids = [...alerts].filter(([, a]) => !a.open && clearNow(choice, a.at, now, ends)).map(([id]) => id);
    for (const m of other) if (!alerts.has(m.messageId) && clearNow(choice, m.at, now, ends)) ids.push(m.messageId);
    for (let i = 0; i < ids.length; i += MAX_AT_ONCE) {
      const some = ids.slice(i, i + MAX_AT_ONCE);
      try {
        await telegramCall("deleteMessages", { chat_id: l.chatId, message_ids: some }, { token });
        gone += some.length;
      } catch (err) {
        // Telegram cannot be reached: the next minute.
        if (telegramDown(err) || telegramSlow(err)) return gone;
        console.error("Chat not cleared:", err instanceof Error ? err.message : err);
        if (chatGone(err)) break;
      }
      // Taken away, or refused for good: not asked for again.
      await prisma.telegramMessage.deleteMany({ where: { chatId: l.chatId, messageId: { in: some } } });
      await prisma.alertDelivery.updateMany({ where: { chatId: l.chatId, messageId: { in: some } }, data: { messageId: null } });
    }
  }
  return gone;
}
