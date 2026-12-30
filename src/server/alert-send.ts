import "server-only";
import { ASKS, AT_ONCE, isSentKind, NOW_OR_NEVER, ON_THE_SPOT, type SentKind } from "@/lib/alerts";
import { onTheRoad } from "@/server/breaks";
import { alertButtons, alertText, answeredLine, lateLine, morningMessage, noAnswerLine, onWayButtons, thanksLine } from "@/lib/alert-text";
import { waitsForMorning } from "@/lib/alert-due";
import { asksDone } from "@/lib/alerts";
import { asksOffice } from "@/lib/journey-due";
import { prisma } from "@/lib/db";
import { heldUntil } from "@/lib/quiet-hours";
import { istDateKey } from "@/lib/time";
import { memberInSitting } from "@/server/parliament";
import { factsFor } from "@/server/private";
import { answeredOf, factsOf, readerOf, recipientsOf } from "@/server/alerts";
import { writeTo } from "@/server/telegram/chat";
import { chatGone, telegramCall, telegramDown, TelegramError, telegramSlow } from "@/server/telegram/api";

// Sends the alerts to Telegram and keeps the messages right: once somebody has answered, every
// other message says who and what, and its buttons go. Each message is claimed in the database
// first, so two workers or a restart do not send it twice.

const MAX_TRIES = 7;
const CLAIM_MS = 2 * 60_000;
/** The member's own login (User.alertLabel). */
const MEMBER = "executive";
/** After a failure the next try waits longer each time: 2, 4, 8 … minutes, so a short trouble does not use them all up. */
const nextTry = (tries: number) => new Date(Date.now() + 2 ** Math.min(tries, 6) * 60_000 - CLAIM_MS);
/** A chat gets at most this many messages in one run. */
const PER_CHAT = 5;
/** Up to this many "at once" alerts get a message each. */
const SEPARATE = 3;

export const appUrl = () => (process.env.BETTER_AUTH_URL ?? "http://localhost:3002").replace(/\/+$/, "");

const PERSON = { select: { id: true, name: true, locale: true, active: true, telegramLink: { select: { id: true, chatId: true, refusedAt: true } } } } as const;
const USER = { select: { id: true, name: true, locale: true, active: true, alertLabel: true, quietFrom: true, quietUntil: true, telegramLink: { select: { id: true, chatId: true, refusedAt: true } } } } as const;

const whoOf = (r: { user: { id: string } | null; person: { id: string } | null }) => ({ userId: r.user?.id ?? null, personId: r.person?.id ?? null });

const OWN: ReadonlySet<string> = new Set<string>([...NOW_OR_NEVER, "daySheet", "onTheWay", "greeting"]);
/** Leaving first, then the day's schedule, the question about the works after it. */
const rank = (kind: string) => (NOW_OR_NEVER.has(kind) ? 0 : kind === "daySheet" ? 1 : kind === "onTheWay" ? 3 : 2);

/** Telegram will not take messages for this chat any more: remembered, and shown to the Global Admin. */
export const refusedChat = (chatId: string) => prisma.telegramLink.updateMany({ where: { chatId, refusedAt: null }, data: { refusedAt: new Date() } });

const send = (token: string, chatId: string, text: string, buttons: unknown[][]) =>
  telegramCall<{ message_id: number }>("sendMessage", { chat_id: chatId, text, link_preview_options: { is_disabled: true }, ...(buttons.length ? { reply_markup: { inline_keyboard: buttons } } : {}) }, { token });

/** Sends what is due. Returns how many messages went out and how many could not. */
export async function sendAlerts(token: string, now = new Date()): Promise<{ sent: number; failed: number }> {
  // Those about the minute are read by themselves: many that wait for the morning never stand in their way.
  const due = (kind: { in: string[] } | { notIn: string[] }) => prisma.alertDelivery.findMany({
    where: {
      sentAt: null,
      sendFrom: { lte: now },
      attempts: { lt: MAX_TRIES },
      AND: [{ OR: [{ claimedAt: null }, { claimedAt: { lt: new Date(now.getTime() - CLAIM_MS) } }] }, { OR: [{ user: { active: true, telegramLink: { refusedAt: null } } }, { person: { active: true, telegramLink: { refusedAt: null } } }] }],
      alert: { kind, state: "open", sendFrom: { lte: now }, expiresAt: { gt: now } },
    },
    select: { id: true, attempts: true, claimedAt: true, user: USER, person: PERSON, alert: { select: { id: true, kind: true, programmeId: true, workId: true, fundId: true, facts: true, sendFrom: true, expiresAt: true, toldAt: true } } },
    orderBy: { sendFrom: "asc" },
    take: 300,
  });
  const rows = (await Promise.all([due({ in: [...NOW_OR_NEVER] }), due({ notIn: [...NOW_OR_NEVER] })])).flat();
  const chats = new Map<string, typeof rows>();
  const sitting = rows.some((r) => r.user?.alertLabel === MEMBER) && (await memberInSitting(prisma, now));
  for (const r of rows) {
    const chatId = (r.user ?? r.person)?.telegramLink?.chatId;
    if (!chatId || !isSentKind(r.alert.kind)) continue;
    // In the house with the messages off: everything to the member waits, these too.
    if (sitting && r.user?.alertLabel === MEMBER) continue;
    // Quiet hours hold everything but "left yet?", "arrived?", "left from there?" and "running late".
    if (!NOW_OR_NEVER.has(r.alert.kind) && heldUntil(now, r.user)) continue;
    if (waitsForMorning(r.alert.kind, factsOf(r.alert.facts), r.alert.expiresAt, now)) continue;
    chats.set(chatId, [...(chats.get(chatId) ?? []), r]);
  }

  const today = istDateKey(now);
  let sent = 0;
  let failed = 0;
  // "Left yet?" cannot wait behind other people's messages.
  const urgent = (list: typeof rows) => Number(list.some((r) => ON_THE_SPOT.has(r.alert.kind)));
  for (const [chatId, list] of [...chats].sort((a, b) => urgent(b[1]) - urgent(a[1]))) {
    const reader = await readerOf(list[0]);
    const now1 = list.filter((r) => AT_ONCE.has(r.alert.kind as SentKind));
    // Many at one time (the first day of a new installation) become one list, not a flood.
    // The question before leaving, the day's schedule and the works on the way are never lines of a list.
    const own = (r: (typeof rows)[number]) => OWN.has(r.alert.kind);
    const flood = now1.filter((r) => !own(r)).length > SEPARATE;
    const once = flood ? now1.filter(own) : now1;
    const morning = list.filter((r) => !once.includes(r));
    // Two or more of the rest become one message.
    const groups = [...once.sort((a, b) => rank(a.alert.kind) - rank(b.alert.kind)).map((r) => [r]), ...(morning.length ? [morning.slice(0, 20)] : [])].slice(0, PER_CHAT);
    for (const group of groups) {
      const ids: string[] = [];
      for (const r of group) {
        const { count } = await prisma.alertDelivery.updateMany({ where: { id: r.id, sentAt: null, claimedAt: r.claimedAt, alert: { state: "open" } }, data: { claimedAt: now, attempts: { increment: 1 } } });
        if (count) ids.push(r.id);
      }
      const mine = group.filter((r) => ids.includes(r.id));
      if (!mine.length) continue;
      const items = await Promise.all(mine.map(async (r) => ({ deliveryId: r.id, kind: r.alert.kind as SentKind, facts: await factsFor(factsOf(r.alert.facts), r.alert.programmeId, whoOf(r)) })));
      const one = items.length === 1 ? items[0] : null;
      // A PA who did not get the question before is told why it comes now.
      const late = one && mine[0].alert.toldAt && mine[0].user?.alertLabel === "pa" ? `${noAnswerLine(true, reader.locale)}\n\n` : "";
      const m = one ? { text: late + alertText(one.kind, one.facts, reader, today, now), buttons: alertButtons(one.kind, one.deliveryId, { ...mine[0].alert, facts: one.facts }, reader, appUrl()) } : morningMessage(items, reader, today, now);
      try {
        const { message_id } = await send(token, chatId, m.text, m.buttons);
        await prisma.alertDelivery.updateMany({ where: { id: { in: ids } }, data: { chatId, messageId: message_id, sentAt: new Date(), problem: null, shownState: one ? "open" : "list" } });
        sent++;
      } catch (err) {
        failed++;
        if (telegramDown(err)) {
          // Not this message's fault: the try is given back, and the next run starts again.
          await prisma.alertDelivery.updateMany({ where: { id: { in: ids }, sentAt: null }, data: { problem: "failed", claimedAt: null, attempts: { decrement: 1 } } });
          console.error("Telegram alert not sent:", err instanceof Error ? err.message : err);
          return { sent, failed };
        }
        const gone = chatGone(err);
        await prisma.alertDelivery.updateMany({ where: { id: { in: ids } }, data: { problem: gone ? "refused" : "failed", ...(gone ? {} : { claimedAt: nextTry(mine[0].attempts + 1) }) } });
        if (gone) {
          await refusedChat(chatId);
          break;
        }
        console.error("Telegram alert not sent:", err instanceof Error ? err.message : err);
        // Telegram answers too slowly: the others wait for the next run.
        if (telegramSlow(err)) return { sent, failed };
      }
    }
  }
  return { sent, failed };
}

/**
 * Messages that still show an open question that is over: the buttons go and one line says who
 * answered what. "Late" is told to the others in a message of its own, because a changed message
 * makes no sound. Only a chat that is still linked to that person is written to.
 */
export async function showAnswers(token: string, alertId?: string): Promise<number> {
  const rows = await prisma.alertDelivery.findMany({
    where: { ...(alertId ? { alertId } : {}), shownState: "open", messageId: { not: null }, editTries: { lt: MAX_TRIES }, alert: { state: { not: "open" }, answeredAt: { gt: new Date(Date.now() - 2 * 86_400_000) }, kind: { in: [...ASKS] } } },
    include: { user: USER, person: PERSON, alert: true },
    take: 200,
  });
  let shown = 0;
  for (const r of rows) {
    const { count } = await prisma.alertDelivery.updateMany({ where: { id: r.id, shownState: "open" }, data: { shownState: r.alert.state } });
    if (!count) continue;
    // Told, not asked: nothing to put right.
    if (r.alert.kind === "journey" && !asksOffice(factsOf(r.alert.facts)) && !asksDone(r.alert.kind, factsOf(r.alert.facts))) continue;
    // The link ended or moved to another phone: nothing more is written there.
    const who = r.user ?? r.person;
    if (!who?.active || who.telegramLink?.chatId !== r.chatId) continue;
    // Taken off the trip or the list meanwhile: the buttons go, but nothing new is told.
    if (!(await recipientsOf(prisma, r.alert)).some((x) => x.userId === r.userId && x.personId === r.personId)) {
      try {
        await telegramCall("editMessageReplyMarkup", { chat_id: r.chatId, message_id: r.messageId, reply_markup: { inline_keyboard: [] } }, { token });
      } catch (err) {
        if (telegramDown(err) || telegramSlow(err)) {
          await prisma.alertDelivery.updateMany({ where: { id: r.id }, data: { shownState: "open", ...(telegramSlow(err) ? { editTries: { increment: 1 } } : {}) } });
          break;
        }
      }
      continue;
    }
    const reader = await readerOf(r);
    const a = await answeredOf(r.alert);
    const kind = r.alert.kind as SentKind;
    const own = a.state === "answered" && ((!!r.userId && r.userId === r.alert.answeredById) || (!!r.personId && r.personId === r.alert.answeredByPersonId));
    const text = `${alertText(kind, await factsFor(a.facts, r.alert.programmeId, r), reader, istDateKey(r.sentAt ?? new Date()))}\n\n${own ? thanksLine(a, reader.locale) : answeredLine(a, reader.locale)}`;
    try {
      // They have left: "arrived" can be said on the same message.
      const there = kind === "leftYet" && a.answer === "left" && a.state === "answered" ? await onTheRoad(r.alert.programmeId!, r) : null;
      await telegramCall("editMessageText", { chat_id: r.chatId, message_id: r.messageId, text, ...(there ? { reply_markup: { inline_keyboard: onWayButtons(r.id, there.pause, reader.locale) } } : {}) }, { token });
      shown++;
    } catch (err) {
      const same = err instanceof TelegramError && err.code === 400 && /not modified|message to edit not found|can't be edited/i.test(err.description);
      if (telegramDown(err)) {
        await prisma.alertDelivery.updateMany({ where: { id: r.id }, data: { shownState: "open" } });
        break;
      }
      if (!same && !chatGone(err)) await prisma.alertDelivery.updateMany({ where: { id: r.id }, data: { shownState: "open", editTries: { increment: 1 } } });
      if (!same) continue;
    }
    if (ON_THE_SPOT.has(kind) && a.answer === "later" && a.state === "answered" && !own && !(r.user?.alertLabel === MEMBER && (await memberInSitting(prisma, new Date()))))
      await writeTo(token, r.chatId!, lateLine(kind, a, reader)).catch((err) => console.error("Telegram note not sent:", err instanceof Error ? err.message : err));
  }
  return shown;
}
