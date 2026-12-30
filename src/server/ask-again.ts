import "server-only";
import { againNow, AGAIN_DEFAULT, type Asked } from "@/lib/ask-again";
import { alertButtons, alertText, noAnswerLine } from "@/lib/alert-text";
import { ON_THE_SPOT, type SentKind } from "@/lib/alerts";
import { prisma } from "@/lib/db";
import { istDateKey } from "@/lib/time";
import { appUrl, refusedChat } from "@/server/alert-send";
import { factsOf, readerOf, recipientsOf } from "@/server/alerts";
import { factsFor } from "@/server/private";
import { getSetting } from "@/server/system-settings";
import { chatGone, telegramCall, telegramDown, telegramSlow } from "@/server/telegram/api";

// "Left yet?", "arrived?", "over?" and "landed?" that nobody answered (src/lib/ask-again.ts). The
// question comes again as a new message, because a changed one makes no sound, and the old one goes,
// so the chat holds it once.

const rounds = async () => {
  const v = await getSetting("alerts.askAgain");
  return v && /^[0-2]$/.test(v) ? Number(v) : AGAIN_DEFAULT;
};
const LINK = { select: { chatId: true, refusedAt: true } } as const;

/** Worker, each minute, before the new alerts go out. */
export async function askUnanswered(token: string | null, now: Date): Promise<{ again: number; told: number }> {
  const n = await rounds();
  if (!n) return { again: 0, told: 0 };
  const alerts = await prisma.alert.findMany({
    where: { state: "open", kind: { in: [...ON_THE_SPOT] }, sendFrom: { lte: now }, expiresAt: { gt: now } },
    include: { deliveries: { include: { user: { select: { name: true, locale: true, active: true, alertLabel: true, telegramLink: LINK } }, person: { select: { name: true, locale: true, active: true, telegramLink: LINK } } } } },
  });
  let again = 0;
  let told = 0;
  for (const a of alerts) {
    const asked = a.deliveries.map((d): Asked => ({ id: d.id, who: d.user?.alertLabel === "executive" ? "member" : d.user?.alertLabel === "pa" ? "pa" : "trip", sentAt: d.sentAt, askedAt: d.askedAt, askedAgain: d.askedAgain }));
    const { ask, tell } = againNow({ sendFrom: a.sendFrom, toldAt: a.toldAt, asked }, n, now);
    if (tell) {
      // From now on the PAs belong to it (recipientsOf); their phones ring too.
      const { count } = await prisma.alert.updateMany({ where: { id: a.id, state: "open", toldAt: null }, data: { toldAt: now } });
      if (count) {
        told++;
        await prisma.alertDelivery.updateMany({ where: { alertId: a.id, user: { alertLabel: "pa" } }, data: { pushedAt: null, pushTries: 0 } });
      }
    }
    if (!token || !ask.length) continue;
    const want = await recipientsOf(prisma, a);
    for (const d of a.deliveries.filter((x) => ask.includes(x.id))) {
      const who = d.user ?? d.person;
      const chatId = who?.active && !who.telegramLink?.refusedAt ? who.telegramLink?.chatId : null;
      // Another phone since, or taken off the trip: not asked again.
      if (!chatId || chatId !== d.chatId || !want.some((w) => w.userId === d.userId && w.personId === d.personId)) continue;
      // In the middle of typing "another time": left alone.
      if (await prisma.alertQuestion.count({ where: { chatId, expiresAt: { gt: now } } })) continue;
      const { count } = await prisma.alertDelivery.updateMany({ where: { id: d.id, askedAgain: d.askedAgain, askedAt: d.askedAt, alert: { state: "open" } }, data: { askedAgain: { increment: 1 }, askedAt: now } });
      if (!count) continue;
      const reader = await readerOf(d);
      const kind = a.kind as SentKind;
      const pa = d.user?.alertLabel === "pa" && !!a.toldAt;
      const facts = await factsFor(factsOf(a.facts), a.programmeId, d);
      const text = `${noAnswerLine(pa, reader.locale)}\n\n${alertText(kind, facts, reader, istDateKey(now))}`;
      try {
        const { message_id } = await telegramCall<{ message_id: number }>("sendMessage", { chat_id: chatId, text, link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: alertButtons(kind, d.id, { ...a, facts }, reader, appUrl()) } }, { token });
        // Answered in this moment: "open" lets showAnswers put this one right too.
        await prisma.alertDelivery.update({ where: { id: d.id }, data: { messageId: message_id, shownState: "open" } });
        again++;
        if (d.messageId) await telegramCall("deleteMessage", { chat_id: chatId, message_id: d.messageId }, { token }).catch(() => undefined);
      } catch (err) {
        if (telegramDown(err)) {
          await prisma.alertDelivery.updateMany({ where: { id: d.id, askedAt: now }, data: { askedAgain: d.askedAgain, askedAt: d.askedAt } });
          return { again, told };
        }
        if (chatGone(err)) await refusedChat(chatId);
        else console.error("Question not asked again:", err instanceof Error ? err.message : err);
        if (telegramSlow(err)) return { again, told };
      }
    }
  }
  return { again, told };
}
