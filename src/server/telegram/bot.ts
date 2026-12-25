import "server-only";
import { z } from "zod";
import { alertWords } from "@/i18n/alert-messages";
import { fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { QUICK, isSentKind, type AlertAnswer } from "@/lib/alerts";
import { alertButtons, alertText, answeredLine, calledAs, readButton, stageButtons, thanksLine } from "@/lib/alert-text";
import { prisma } from "@/lib/db";
import { readSnooze } from "@/lib/snooze-text";
import { stagesAhead } from "@/lib/stage-list";
import { esc } from "@/lib/tg-html";
import { istDateKey } from "@/lib/time";
import type { Doer } from "@/server/alert-settle";
import { appUrl, showAnswers } from "@/server/alert-send";
import { answerAlert, answeredOf, factsOf, readerOf, recipientsOf, type AnswerResult } from "@/server/alerts";
import { stageData } from "@/server/works";
import { telegramCall } from "./api";
import { dropLink, linkByCode, linkByPhone, ownerOf, type Owner } from "./links";

// What the bot does with one update from Telegram. Everything in it comes from outside: it is
// checked here, the chat's owner is read from the database, and a button works only for somebody
// the alert was sent to and who would still get it today. Updates are read by the worker (long
// polling), so there is no address on the internet that takes them.

const From = z.object({ id: z.number().int(), is_bot: z.boolean().optional(), username: z.string().max(64).optional(), language_code: z.string().max(20).optional() });
const ChatIn = z.object({ id: z.number().int(), type: z.string() });
const Update = z.object({
  update_id: z.number().int(),
  message: z.object({ message_id: z.number().int(), from: From.optional(), chat: ChatIn, text: z.string().max(5000).optional(), contact: z.object({ phone_number: z.string().max(40), user_id: z.number().int().optional() }).optional() }).optional(),
  callback_query: z.object({ id: z.string().max(100), from: From, data: z.string().max(64).optional(), message: z.object({ message_id: z.number().int(), chat: ChatIn }).optional() }).optional(),
});

const QUESTION_MINUTES = 30;

// Per chat, in memory (one worker): 30 updates a minute, 5 wrong codes or numbers an hour.
const seen = new Map<string, number[]>();
function tooMany(key: string, max: number, ms: number): boolean {
  const now = Date.now();
  if (seen.size > 5000) for (const [k, v] of seen) if (now - (v.at(-1) ?? 0) > 3_600_000) seen.delete(k);
  const list = (seen.get(key) ?? []).filter((t) => now - t < ms);
  list.push(now);
  seen.set(key, list.slice(-max - 1));
  return list.length > max;
}

const doerOf = (o: Owner): Doer => ({ actor: o.user ? { kind: "user", id: o.user.id, name: o.user.name } : { kind: "staff", id: o.person!.id, name: o.person!.name }, via: "telegram" });
const localeOf = (o: Owner | null, code?: string): Locale => (o ? ((o.user ?? o.person)!.locale === "en" ? "en" : "ml") : code?.startsWith("en") ? "en" : "ml");

const LANGUAGES = { inline_keyboard: [[{ text: "മലയാളം", callback_data: "l:ml" }, { text: "English", callback_data: "l:en" }]] };

export async function handleUpdate(raw: unknown, token: string): Promise<void> {
  const p = Update.safeParse(raw);
  if (!p.success) return;
  const { message, callback_query: tap } = p.data;
  if (message?.from && !message.from.is_bot && message.chat.type === "private") return onMessage(message as Message, token);
  if (tap && tap.message?.chat.type === "private") return onTap(tap as Tap, token);
}

type Message = NonNullable<z.infer<typeof Update>["message"]> & { from: z.infer<typeof From> };
type Tap = NonNullable<z.infer<typeof Update>["callback_query"]> & { message: { message_id: number; chat: { id: number; type: string } } };

async function onMessage(m: Message, token: string) {
  const chatId = String(m.chat.id);
  const owner = await ownerOf(chatId, String(m.from.id));
  const locale = localeOf(owner, m.from.language_code);
  const w = alertWords(locale);
  const say = (text: string, markup?: unknown) => telegramCall("sendMessage", { chat_id: chatId, text, ...(markup ? { reply_markup: markup } : {}), link_preview_options: { is_disabled: true } }, { token });
  if (tooMany(`m:${chatId}`, 30, 60_000)) {
    // Said once; after that quiet until the minute is over.
    if (!tooMany(`s:${chatId}`, 1, 60_000)) await say(w.bot.slow);
    return;
  }
  const chat = { chatId, telegramUserId: String(m.from.id), username: m.from.username ?? null };
  const text = (m.text ?? "").trim();

  if (m.contact) {
    // Only the sender's own number: a forwarded or typed contact has another id or none.
    if (m.contact.user_id !== m.from.id) return void (await say(w.bot.notOwn));
    if (tooMany(`c:${chatId}`, 5, 3_600_000)) return void (await say(w.bot.slow));
    const r = await linkByPhone(m.contact.phone_number, chat);
    if (!r.ok) return void (await say(w.bot[r.why], { remove_keyboard: true }));
    await say(esc(fmt(w.bot.linkedPerson, { name: r.name })), { remove_keyboard: true });
    return void (await say(w.bot.language, LANGUAGES));
  }

  const start = /^\/start(?:@\w+)?(?:\s+(\S+))?$/.exec(text);
  if (start) {
    if (start[1]) {
      if (tooMany(`c:${chatId}`, 5, 3_600_000)) return void (await say(w.bot.slow));
      const linked = await linkByCode(start[1], chat);
      if (linked === "taken") return void (await say(w.bot.chatTaken));
      if (!linked) return void (await say(w.bot.codeBad));
      return void (await say(esc(fmt(alertWords(linked.locale === "en" ? "en" : "ml").bot.linkedLogin, { name: linked.name })), { remove_keyboard: true }));
    }
    if (owner) return void (await say(esc(fmt(w.bot.hello, { name: calledAs(await readerOf(owner)) }))));
    return void (await say(w.bot.welcome, { keyboard: [[{ text: w.bot.share, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true }));
  }
  if (!owner) return void (await say(w.bot.welcome, { keyboard: [[{ text: w.bot.share, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true }));
  if (/^\/stop(@\w+)?$/.test(text)) {
    const d = doerOf(owner);
    await prisma.$transaction((tx) => dropLink(tx, owner.userId ? { userId: owner.userId } : { personId: owner.personId! }, d.actor, "telegram", "by the person"));
    return void (await say(w.bot.unlinked));
  }
  if (/^\/(language|lang)(@\w+)?$/.test(text)) return void (await say(w.bot.language, LANGUAGES));

  const q = await prisma.alertQuestion.findUnique({ where: { chatId }, include: { alert: { select: { state: true, kind: true } } } });
  if (!q || !text) return void (await say(w.bot.help));
  if (q.expiresAt <= new Date()) {
    await prisma.alertQuestion.deleteMany({ where: { chatId } });
    return void (await say(w.questionOver));
  }
  const unit = q.unit === "minutes" ? "minutes" : "days";
  if (q.alert.state === "open") {
    const value = readSnooze(text, unit);
    // Not clear: asked again, nothing changed.
    if (value === null) return void (await say(unit === "minutes" ? w.unclearMinutes : w.unclearDays, { force_reply: true }));
    if (!(await mayStill(owner, q.deliveryId))) {
      await prisma.alertQuestion.deleteMany({ where: { chatId } });
      return void (await say(w.notYours));
    }
    // Taken before the answer: a second message at the same moment finds no question.
    if (!(await prisma.alertQuestion.deleteMany({ where: { chatId, deliveryId: q.deliveryId } })).count) return;
    const r = await answerAlert(doerOf(owner), q.alertId, { type: "later", value });
    await say(resultLine(r, locale));
    return void (await showAnswers(token, q.alertId));
  }
  await prisma.alertQuestion.deleteMany({ where: { chatId } });
  await say(w.settled);
}

const resultLine = (r: AnswerResult, locale: Locale): string => {
  const w = alertWords(locale);
  if (r.ok) return thanksLine(r.answered, locale);
  return r.why === "answered" ? esc(fmt(w.already, { name: r.name ?? "" })) : r.why === "tooLate" ? w.tooLate : w.settled;
};

/** The delivery this button belongs to, if it was sent to this person and still would be. */
async function mayStill(o: Owner, deliveryId: string) {
  const d = await prisma.alertDelivery.findFirst({ where: { id: deliveryId, sentAt: { not: null }, ...(o.userId ? { userId: o.userId } : { personId: o.personId }) }, include: { alert: true } });
  if (!d || !isSentKind(d.alert.kind)) return null;
  // An answered alert is only told about; an open one needs the person to be one of its people today.
  if (d.alert.state === "open" && !(await recipientsOf(prisma, d.alert)).some((r) => r.userId === o.userId && r.personId === o.personId)) return null;
  return d;
}

async function onTap(q: Tap, token: string) {
  const chatId = String(q.message.chat.id);
  const owner = await ownerOf(chatId, String(q.from.id));
  const locale = localeOf(owner, q.from.language_code);
  const w = alertWords(locale);
  let toast: string | null = null;
  const plain = (s: string) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&amp;/g, "&").slice(0, 190);
  try {
    if (tooMany(`m:${chatId}`, 30, 60_000)) toast = w.bot.slow;
    else if (!owner) toast = w.notYours;
    else toast = await tapped(q, owner, chatId, locale, token);
  } catch (err) {
    toast = w.failed;
    console.error("Telegram button failed:", err instanceof Error ? err.message : err);
  }
  // Always answered, or the button keeps turning on the phone.
  await telegramCall("answerCallbackQuery", { callback_query_id: q.id, ...(toast ? { text: plain(toast) } : {}) }, { token }).catch(() => undefined);
}

/** Does what the button says; the text is shown for a moment on the phone. */
async function tapped(q: Tap, owner: Owner, chatId: string, locale: Locale, token: string): Promise<string | null> {
  const w = alertWords(locale);
  const lang = /^l:(ml|en)$/.exec(q.data ?? "")?.[1] as Locale | undefined;
  if (lang) {
    if (owner.userId) await prisma.user.update({ where: { id: owner.userId }, data: { locale: lang } });
    else await prisma.person.update({ where: { id: owner.personId! }, data: { locale: lang } });
    const set = alertWords(lang).bot.languageSet;
    await telegramCall("editMessageText", { chat_id: chatId, message_id: q.message.message_id, text: set }, { token }).catch(() => undefined);
    return set;
  }
  if (q.data === "t:ok") {
    const { count } = await prisma.telegramLink.updateMany({ where: { id: owner.id, testSentAt: { not: null }, testOkAt: null }, data: { testOkAt: new Date() } });
    if (count) await telegramCall("editMessageText", { chat_id: chatId, message_id: q.message.message_id, text: w.bot.testOk }, { token }).catch(() => undefined);
    return w.bot.testOk;
  }

  const b = readButton(q.data);
  if (!b) return w.notYours;
  const d = await mayStill(owner, b.deliveryId);
  if (!d || !isSentKind(d.alert.kind)) return w.notYours;
  const kind = d.alert.kind;
  const reader = await readerOf(owner);
  if (d.alert.state !== "open") {
    await showAnswers(token, d.alertId);
    return d.alert.state === "answered" ? answeredLine(answeredOf(d.alert), locale) : w.settled;
  }

  const file = kind === "fileStuck" || kind === "fileStill";
  const stages = async () => {
    const work = await prisma.work.findUnique({ where: { id: d.alert.workId! }, select: { categoryId: true, moves: { orderBy: [{ onDay: "desc" }, { createdAt: "desc" }], select: { stageId: true, stage: { select: { position: true } } } } } });
    if (!work) return [];
    const data = await stageData(prisma, work.categoryId, d.alert.workId!);
    return stagesAhead(data.list, work.moves[0]?.stageId ?? null, new Set(work.moves.map((m) => m.stageId)), work.moves[0]?.stage.position, new Set(data.plan.filter((x) => x.mode === "added").map((x) => x.stageId)));
  };
  const keyboard = (rows: unknown) => telegramCall("editMessageReplyMarkup", { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: rows } }, { token });

  let answer: AlertAnswer;
  switch (b.pressed.type) {
    case "view": {
      // From the morning message: its own message with the buttons, now the one that is kept right.
      const { message_id } = await telegramCall<{ message_id: number }>(
        "sendMessage",
        { chat_id: chatId, text: alertText(kind, factsOf(d.alert.facts), reader, istDateKey(new Date())), link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: alertButtons(kind, d.id, d.alert, reader, appUrl()) } },
        { token },
      );
      await prisma.alertDelivery.update({ where: { id: d.id }, data: { messageId: message_id, chatId, shownState: "open" } });
      return null;
    }
    case "other": {
      const unit = QUICK[kind]?.unit;
      if (!unit) return w.notYours;
      const data = { alertId: d.alertId, deliveryId: d.id, unit, expiresAt: new Date(Date.now() + QUESTION_MINUTES * 60_000), createdAt: new Date() };
      await prisma.alertQuestion.upsert({ where: { chatId }, create: { chatId, ...data }, update: data });
      await telegramCall("sendMessage", { chat_id: chatId, text: unit === "minutes" ? w.askMinutes : w.askDays, reply_markup: { force_reply: true } }, { token });
      return null;
    }
    case "stages":
      if (!file) return w.notYours;
      await keyboard(stageButtons(d.id, await stages(), locale));
      return w.whichStage;
    case "back":
      await keyboard(alertButtons(kind, d.id, d.alert, reader, appUrl()));
      return null;
    case "stage": {
      const id8 = b.pressed.id8;
      const found = file ? (await stages()).filter((s) => s.id.replaceAll("-", "").endsWith(id8)) : [];
      if (found.length !== 1) return w.tooLate;
      answer = { type: "moved", stageId: found[0].id };
      break;
    }
    case "answer":
      answer = b.pressed.answer;
  }
  const r = await answerAlert(doerOf(owner), d.alertId, answer);
  await showAnswers(token, d.alertId);
  return resultLine(r, locale);
}
