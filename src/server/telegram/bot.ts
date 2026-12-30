import "server-only";
import { z } from "zod";
import { alertWords } from "@/i18n/alert-messages";
import { clockWords, fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { QUICK, isSentKind, leftYetKey, mayAnswer, truthOf, type AlertAnswer } from "@/lib/alerts";
import { dueAt } from "@/lib/programme-rules";
import { alertButtons, alertText, answeredLine, breakButtons, calledAs, minutesWords, onWayButtons, readButton, stageButtons, thanksLine, timeWords, visitAsk, whenButtons, type Reader } from "@/lib/alert-text";
import { dayText, monthText, readAsked } from "@/lib/day-sheet";
import { readWayFacts } from "@/lib/on-the-way";
import { isRole } from "@/lib/roles";
import { at } from "@/lib/alert-due";
import { prisma } from "@/lib/db";
import { readTyped } from "@/lib/mark-time";
import { maskPhones } from "@/lib/mask-phones";
import { readSnooze } from "@/lib/snooze-text";
import { stagesAhead } from "@/lib/stage-list";
import { esc } from "@/lib/tg-html";
import { istDateKey } from "@/lib/time";
import { BREAK_LENGTHS } from "@/lib/trip-break";
import { onTheRoad, roadTo, sayBreakIn, thereNow } from "@/server/breaks";
import type { Doer } from "@/server/alert-settle";
import { endPlace, keepPlace } from "@/server/live-places";
import { factsFor } from "@/server/private";
import { appUrl, showAnswers } from "@/server/alert-send";
import { answerAlert, answeredOf, factsOf, readerOf, recipientsOf, type AnswerResult } from "@/server/alerts";
import { sheetOfDay, sheetOfMonth } from "@/server/day-sheet";
import { markTripIn, whenAsked } from "@/server/trip-marks";
import { addVisit, skipVisit, visitTimes, visitWork, type VisitWork } from "@/server/visits";
import { stageData } from "@/server/works";
import { telegramCall } from "./api";
import { rememberMessage, writeTo } from "./chat";
import { dropLink, linkByCode, linkByPhone, ownerOf, type Owner } from "./links";

// What the bot does with one update from Telegram. Everything in it comes from outside: it is
// checked here, the chat's owner is read from the database, and a button works only for somebody
// the alert was sent to and who would still get it today. Updates are read by the worker (long
// polling), so there is no address on the internet that takes them.

const From = z.object({ id: z.number().int(), is_bot: z.boolean().optional(), username: z.string().max(64).optional(), language_code: z.string().max(20).optional() });
const ChatIn = z.object({ id: z.number().int(), type: z.string() });
// A live location: the first place comes as a message, the later ones as changes of it.
const PlaceIn = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), live_period: z.number().int().positive().optional() });
const Update = z.object({
  update_id: z.number().int(),
  message: z.object({ message_id: z.number().int(), from: From.optional(), chat: ChatIn, text: z.string().max(5000).optional(), contact: z.object({ phone_number: z.string().max(40), user_id: z.number().int().optional() }).optional(), date: z.number().int().optional(), location: PlaceIn.optional(), forward_origin: z.unknown().optional() }).optional(),
  edited_message: z.object({ message_id: z.number().int(), from: From.optional(), chat: ChatIn, date: z.number().int(), edit_date: z.number().int().optional(), location: PlaceIn.optional(), forward_origin: z.unknown().optional() }).optional(),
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
  const { message, edited_message: moved, callback_query: tap } = p.data;
  // Only a live location is read from a changed message; other changes mean nothing here.
  // Somebody else's place sent on is never taken as this person's.
  if (moved?.forward_origin) return;
  if (moved?.location) return moved.from && !moved.from.is_bot && moved.chat.type === "private" ? onMove({ ...moved, from: moved.from, location: moved.location }, token) : undefined;
  if (message?.from && !message.from.is_bot && message.chat.type === "private") return onMessage(message as Message, token);
  if (tap && tap.message?.chat.type === "private") return onTap(tap as Tap, token);
}

type Message = NonNullable<z.infer<typeof Update>["message"]> & { from: z.infer<typeof From> };
type Tap = NonNullable<z.infer<typeof Update>["callback_query"]> & { message: { message_id: number; chat: { id: number; type: string } } };

const lastPlace = new Map<string, number>();
/** Places may come many times a minute: one every few seconds is enough, and the newest still gets through. */
function placeTooSoon(chatId: string): boolean {
  const now = Date.now();
  if (now - (lastPlace.get(chatId) ?? 0) < 3_000) return true;
  if (lastPlace.size > 2000) lastPlace.clear();
  lastPlace.set(chatId, now);
  return false;
}

/** A later place of a live location, or its end. Something is written back only when it begins to count. */
async function onMove(m: { message_id: number; from: z.infer<typeof From>; chat: { id: number }; date: number; edit_date?: number; location: z.infer<typeof PlaceIn> }, token: string) {
  const chatId = String(m.chat.id);
  const owner = await ownerOf(chatId, String(m.from.id));
  if (!owner) return;
  if (!m.location.live_period) return void (await endPlace(owner, doerOf(owner), m.message_id));
  if (placeTooSoon(chatId)) return;
  const r = await keepPlace(owner, doerOf(owner), { messageId: m.message_id, place: { lat: m.location.latitude, lng: m.location.longitude }, period: m.location.live_period, startedAt: new Date(m.date * 1000), at: new Date((m.edit_date ?? m.date) * 1000) });
  // Put on a journey only now, while they were sharing already: they are told that it is seen.
  if (r === "on") await writeTo(token, chatId, alertWords(localeOf(owner, m.from.language_code)).bot.liveOn);
}

async function onMessage(m: Message, token: string) {
  const chatId = String(m.chat.id);
  const owner = await ownerOf(chatId, String(m.from.id));
  const locale = localeOf(owner, m.from.language_code);
  const w = alertWords(locale);
  const say = (text: string, markup?: unknown) => writeTo(token, chatId, text, markup);
  if (tooMany(`m:${chatId}`, 30, 60_000)) {
    // Said once; after that quiet until the minute is over.
    if (!tooMany(`s:${chatId}`, 1, 60_000)) await say(w.bot.slow);
    return;
  }
  const chat = { chatId, telegramUserId: String(m.from.id), username: m.from.username ?? null };
  const text = (m.text ?? "").trim();

  // The place itself is not kept in the chat's list: Telegram shows it as long as it is shared.
  if (owner && !m.location) await rememberMessage(chatId, m.message_id);

  if (m.location) {
    if (!owner) return void (await say(w.bot.welcome, { keyboard: [[{ text: w.bot.share, request_contact: true }]], resize_keyboard: true, one_time_keyboard: true }));
    // Somebody else's place sent on, or one point only: not where this person is going.
    if (m.forward_origin || !m.location.live_period || !m.date) return void (await say(w.bot.liveHow));
    const r = await keepPlace(owner, doerOf(owner), { messageId: m.message_id, place: { lat: m.location.latitude, lng: m.location.longitude }, period: m.location.live_period, startedAt: new Date(m.date * 1000), at: new Date(m.date * 1000) });
    if (r === "on") await say(w.bot.liveOn);
    if (r === "notFor") await say(w.bot.liveNotFor);
    return;
  }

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

  // "schedule", "today" or a date: no question waits for these words, so they are read first.
  const asked = readAsked(text, istDateKey(new Date()));
  if (asked) {
    const may = await maySee(owner);
    if (!may) return void (await say(w.sheet.notFor));
    if (asked.type === "badDate") return void (await say(w.sheet.badDate));
    if (asked.type === "ask" && may === "all") return void (await say(w.sheet.ask, scheduleButtons(locale)));
    const today = istDateKey(new Date());
    if (may === "today" && asked.type === "day" && asked.day !== today) return void (await say(w.sheet.onlyToday));
    const day = asked.type === "day" ? asked.day : today;
    return void (await say(dayText(day, await sheetOfDay(day, new Date()), locale, !owner.user)));
  }

  const q = await prisma.alertQuestion.findUnique({ where: { chatId }, include: { alert: { select: { state: true, kind: true } } } });
  if (!q || !text) return void (await say(w.bot.help));
  if (q.expiresAt <= new Date()) {
    await prisma.alertQuestion.deleteMany({ where: { chatId } });
    return void (await say(w.questionOver));
  }
  const unit = q.unit === "minutes" ? "minutes" : "days";
  if (q.alert.state === "open") {
    let answer: AlertAnswer;
    if (q.unit === "clock") {
      const at = readTyped(text);
      if (!at) return void (await say(w.unclearClock, { force_reply: true }));
      answer = { type: q.alert.kind === "arrivedYet" ? "arrived" : "left", at };
    } else {
      const value = readSnooze(text, unit);
      // Not clear: asked again, nothing changed.
      if (value === null) return void (await say(unit === "minutes" ? w.unclearMinutes : w.unclearDays, { force_reply: true }));
      answer = { type: "later", value };
    }
    if (!(await mayStill(owner, q.deliveryId))) {
      await prisma.alertQuestion.deleteMany({ where: { chatId } });
      return void (await say(w.notYours));
    }
    // Taken before the answer: a second message at the same moment finds no question.
    if (!(await prisma.alertQuestion.deleteMany({ where: { chatId, deliveryId: q.deliveryId } })).count) return;
    const r = await answerAlert(doerOf(owner), q.alertId, answer);
    // A time that cannot be: the question stays for another one.
    if (!r.ok && (r.why === "timeFuture" || r.why === "timeOrder")) {
      await prisma.alertQuestion.createMany({ data: [{ chatId, alertId: q.alertId, deliveryId: q.deliveryId, unit: q.unit, expiresAt: q.expiresAt }], skipDuplicates: true });
      return void (await say(w[r.why], { force_reply: true }));
    }
    await say(resultLine(r, locale));
    return void (await showAnswers(token, q.alertId));
  }
  await prisma.alertQuestion.deleteMany({ where: { chatId } });
  await say(w.settled);
}

/**
 * What of the schedule this chat may read: a login everything, as in the app; somebody without one
 * only today's, and only when the Global Admin ticked them for it.
 */
async function maySee(o: Owner): Promise<"all" | "today" | null> {
  if (o.user) return "all";
  return (await prisma.person.findFirst({ where: { id: o.personId!, active: true, daySheet: true }, select: { id: true } })) ? "today" : null;
}

const scheduleButtons = (locale: Locale) => {
  const w = alertWords(locale).sheet;
  return { inline_keyboard: [[{ text: w.today, callback_data: "d:today" }, { text: w.thisMonth, callback_data: "d:month" }], [{ text: w.date, callback_data: "d:date" }]] };
};

const resultLine = (r: AnswerResult, locale: Locale): string => {
  const w = alertWords(locale);
  if (r.ok) return thanksLine(r.answered, locale);
  return r.why === "answered" ? esc(fmt(w.already, { name: r.name ?? w.theOffice })) : r.why === "when" ? w.whenLeft : r.why === "tooLate" || r.why === "timeFuture" || r.why === "timeOrder" ? w[r.why] : w.settled;
};

/** The delivery this button belongs to, if it was sent to this person and still would be. */
async function mayStill(o: Owner, deliveryId: string) {
  const d = await prisma.alertDelivery.findFirst({ where: { id: deliveryId, sentAt: { not: null }, ...(o.userId ? { userId: o.userId } : { personId: o.personId }) }, include: { alert: true } });
  if (!d || !isSentKind(d.alert.kind)) return null;
  // Also for an answered one: who answered what is told only to somebody it is still meant for.
  if (!(await recipientsOf(prisma, d.alert)).some((r) => r.userId === o.userId && r.personId === o.personId)) return null;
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

  const which = /^d:(today|month|date)$/.exec(q.data ?? "")?.[1];
  if (which) {
    const may = await maySee(owner);
    if (may !== "all") return may ? w.sheet.onlyToday : w.sheet.notFor;
    const say = (text: string, markup?: unknown) => writeTo(token, chatId, text, markup);
    const now = new Date();
    const today = istDateKey(now);
    if (which === "date") await say(w.sheet.askDate, { force_reply: true, input_field_placeholder: "25/12/2026" });
    else if (which === "today") await say(dayText(today, await sheetOfDay(today, now), locale, false));
    else for (const part of monthText(today.slice(0, 7), await sheetOfMonth(today.slice(0, 7), now), locale)) await say(part);
    return null;
  }

  const b = readButton(q.data);
  if (!b) return w.notYours;
  const d = await mayStill(owner, b.deliveryId);
  if (!d || !isSentKind(d.alert.kind)) return w.notYours;
  const kind = d.alert.kind;
  const reader = await readerOf(owner);
  const seenFacts = () => factsFor(factsOf(d.alert.facts), d.alert.programmeId, owner);
  // "Arrived" on the message that says they have left.
  if (kind === "leftYet" && d.alert.state === "answered" && b.pressed.type === "answer" && b.pressed.answer.type === "arrived" && b.pressed.answer.at !== "due") {
    const p = await prisma.programme.findUnique({ where: { id: d.alert.programmeId! }, select: { id: true, startsAt: true, reachAt: true } });
    // Moved to another time since: this message was about the old one.
    if (!p || truthOf(d.alert.key) !== leftYetKey(p.id, dueAt(p))) return w.settled;
    const now = new Date();
    const given = b.pressed.answer.at;
    const when = given ? null : await whenAsked(p.id, "arrived", now);
    if (when) {
      // A time of one's own is typed for the open "arrived?" of this person, if it was sent.
      const mine = await prisma.alertDelivery.findFirst({ where: { sentAt: { not: null }, ...(owner.userId ? { userId: owner.userId } : { personId: owner.personId }), alert: { kind: "arrivedYet", state: "open", programmeId: p.id } }, orderBy: { sentAt: "desc" }, select: { id: true } });
      await telegramCall("editMessageReplyMarkup", { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: whenButtons(d.id, "arrived", when.onTime, mine?.id ?? null, locale) } }, { token }).catch(() => undefined);
      return w.whenArrived;
    }
    const r = await prisma.$transaction((tx) => markTripIn(tx, doerOf(owner), p.id, "arrived", now, given));
    // Too soon after leaving: the button stays.
    if (r.ok) await telegramCall("editMessageReplyMarkup", { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: [] } }, { token }).catch(() => undefined);
    return r.ok ? (r.already ? w.settled : esc(fmt(w.thanks.arrived, { time: typeof given === "object" ? clockWords(given.clock) : timeWords(now) }))) : w.tooLate;
  }
  // A break on the way, on the same message.
  if (kind === "leftYet" && d.alert.state === "answered" && (b.pressed.type === "break" || b.pressed.type === "go" || b.pressed.type === "onWay")) {
    const p = await prisma.programme.findUnique({ where: { id: d.alert.programmeId! }, select: { id: true, startsAt: true, reachAt: true } });
    if (!p || truthOf(d.alert.key) !== leftYetKey(p.id, dueAt(p))) return w.settled;
    const show = (rows: unknown) => telegramCall("editMessageReplyMarkup", { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: rows } }, { token }).catch(() => undefined);
    const minutes = b.pressed.type === "break" ? b.pressed.minutes : 0;
    const now = new Date();
    if (b.pressed.type === "break" && minutes === null && (await onTheRoad(p.id, owner, now))?.pause === 0) {
      await show(breakButtons(d.id, b.pressed.kind, locale));
      return b.pressed.kind ? w.breakAsk : w.breakWhat;
    }
    let said: string | null = null;
    if (b.pressed.type !== "onWay" && minutes !== null) {
      const act = b.pressed.type === "go" ? ("go" as const) : minutes ? { minutes, kind: b.pressed.kind, words: null } : ("back" as const);
      if (minutes && !BREAK_LENGTHS.some((n) => n === minutes)) return w.notYours;
      const { road } = await roadTo(p.id);
      const r = await prisma.$transaction((tx) => sayBreakIn(tx, doerOf(owner), p.id, act, road, now));
      const there = r.ok && !r.already && minutes ? await thereNow(p.id, dueAt(p)) : null;
      said = !r.ok ? (r.say === "notWithThem" ? w.notWithThem : w.tooLate) : r.already ? w.settled : minutes ? [fmt(w.breakOn, { n: minutesWords(minutes, w) }), there && fmt(there.late ? w.thereLate : w.there, { time: timeWords(there.at), n: minutesWords(there.late, w) })].filter(Boolean).join("\n") : act === "go" ? w.breakOver : w.breakBack;
    }
    // What is true now, also when somebody else said it.
    const on = await onTheRoad(p.id, owner, now);
    await show(on ? onWayButtons(d.id, on.pause, locale) : []);
    return said ?? (on ? null : w.settled);
  }
  if (d.alert.state !== "open") {
    await showAnswers(token, d.alertId);
    return d.alert.state === "answered" ? answeredLine(await answeredOf(d.alert), locale) : w.settled;
  }

  const file = kind === "fileStuck" || kind === "fileStill";
  const stages = async () => {
    const work = await prisma.work.findUnique({ where: { id: d.alert.workId! }, select: { categoryId: true, moves: { orderBy: [{ onDay: "desc" }, { createdAt: "desc" }], select: { stageId: true, stage: { select: { position: true } } } } } });
    if (!work) return [];
    const data = await stageData(prisma, work.categoryId, d.alert.workId!);
    return stagesAhead(data.list, work.moves[0]?.stageId ?? null, new Set(work.moves.map((m) => m.stageId)), work.moves[0]?.stage.position, new Set(data.plan.filter((x) => x.mode === "added").map((x) => x.stageId)));
  };
  const keyboard = (rows: unknown) => telegramCall("editMessageReplyMarkup", { chat_id: chatId, message_id: q.message.message_id, reply_markup: { inline_keyboard: rows } }, { token });

  if (b.pressed.type === "visit") {
    if (kind !== "onTheWay" || !owner.user) return w.notYours;
    return visit(b.pressed, d.id, String(factsOf(d.alert.facts).day ?? ""), readWayFacts(factsOf(d.alert.facts)).map((x) => x.id), owner.user, reader, chatId, token);
  }
  if (b.pressed.type === "skipVisit") {
    if (kind !== "onTheWay" || !owner.user) return w.notYours;
    const f = factsOf(d.alert.facts);
    const id8 = b.pressed.id8;
    const works = readWayFacts(f).filter((x) => x.id.replaceAll("-", "").endsWith(id8));
    if (works.length !== 1) return w.settled;
    await skipVisit(doerOf(owner), works[0].id, String(f.day));
    const now = await prisma.alert.findUnique({ where: { id: d.alertId }, select: { state: true, facts: true, workId: true, fundId: true } });
    if (now?.state !== "open") await showAnswers(token, d.alertId);
    else await telegramCall("editMessageText", { chat_id: chatId, message_id: q.message.message_id, text: alertText(kind, factsOf(now.facts), reader, istDateKey(new Date())), link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: alertButtons(kind, d.id, now, reader, appUrl()) } }, { token }).catch(() => undefined);
    return w.visit.skipped;
  }
  let answer: AlertAnswer;
  switch (b.pressed.type) {
    case "view": {
      // From the morning message: its own message with the buttons, now the one that is kept right.
      const { message_id } = await telegramCall<{ message_id: number }>(
        "sendMessage",
        { chat_id: chatId, text: alertText(kind, await seenFacts(), reader, istDateKey(new Date())), link_preview_options: { is_disabled: true }, reply_markup: { inline_keyboard: alertButtons(kind, d.id, { ...d.alert, facts: await seenFacts() }, reader, appUrl()) } },
        { token },
      );
      // The list it stood in is no longer known by this alert: it goes with the others.
      await rememberMessage(chatId, q.message.message_id);
      await prisma.alertDelivery.update({ where: { id: d.id }, data: { messageId: message_id, chatId, shownState: "open" } });
      return null;
    }
    case "other": {
      const unit = QUICK[kind]?.unit;
      if (!unit) return w.notYours;
      const data = { alertId: d.alertId, deliveryId: d.id, unit, expiresAt: new Date(Date.now() + QUESTION_MINUTES * 60_000), createdAt: new Date() };
      await prisma.alertQuestion.upsert({ where: { chatId }, create: { chatId, ...data }, update: data });
      await writeTo(token, chatId, unit === "minutes" ? w.askMinutes : w.askDays, { force_reply: true });
      return null;
    }
    case "clock": {
      if (!mayAnswer(kind, { type: "left" }) && !mayAnswer(kind, { type: "arrived" })) return w.notYours;
      const data = { alertId: d.alertId, deliveryId: d.id, unit: "clock", expiresAt: new Date(Date.now() + QUESTION_MINUTES * 60_000), createdAt: new Date() };
      await prisma.alertQuestion.upsert({ where: { chatId }, create: { chatId, ...data }, update: data });
      await writeTo(token, chatId, w.askClock, { force_reply: true });
      return null;
    }
    case "stages":
      if (!file) return w.notYours;
      await keyboard(stageButtons(d.id, await stages(), locale));
      return w.whichStage;
    case "back":
      await keyboard(alertButtons(kind, d.id, { ...d.alert, facts: await seenFacts() }, reader, appUrl()));
      return null;
    case "stage": {
      const id8 = b.pressed.id8;
      const found = file ? (await stages()).filter((s) => s.id.replaceAll("-", "").endsWith(id8)) : [];
      if (found.length !== 1) return w.tooLate;
      answer = { type: "moved", stageId: found[0].id };
      break;
    }
    case "break":
    case "go":
    case "onWay":
      return w.settled;
    case "answer":
      answer = b.pressed.answer;
  }
  // "Not needed" about a ticket or a stop is the office's word; somebody without a login does not even see it.
  if ((kind === "journey" || kind === "onTheWay") && !owner.user) return w.notYours;
  const r = await answerAlert(doerOf(owner), d.alertId, answer);
  if (!r.ok && r.why === "when") {
    // Tapped late: the same message asks when it was.
    await keyboard(whenButtons(d.id, r.when.step, r.when.onTime, d.id, locale)).catch(() => undefined);
    return w.whenLeft;
  }
  await showAnswers(token, d.alertId);
  return resultLine(r, locale);
}

/** "Shall we stop there?": first the times that fit, then the programme itself, added once. */
async function visit(p: { id8: string; at: string | null }, deliveryId: string, day: string, ids: string[], user: { id: string }, reader: Reader, chatId: string, token: string): Promise<string | null> {
  const w = alertWords(reader.locale);
  const found = ids.filter((id) => id.replaceAll("-", "").endsWith(p.id8));
  const work: VisitWork | null = found.length === 1 ? await visitWork(prisma, found[0]) : null;
  if (!work || day < istDateKey(new Date())) return w.settled;
  const say = (text: string, buttons: unknown[][] = []) => writeTo(token, chatId, text, buttons.length ? { inline_keyboard: buttons } : undefined);
  if (!p.at) {
    const m = visitAsk(deliveryId, work, day, await visitTimes(work, day, new Date()), reader, appUrl());
    await say(m.text, m.buttons);
    return null;
  }
  const u = await prisma.user.findFirst({ where: { id: user.id, active: true }, select: { id: true, name: true, username: true, role: true, locale: true } });
  if (!u || !isRole(u.role)) return w.notYours;
  const r = await addVisit({ ...u, username: u.username ?? "", role: u.role }, work, day, p.at, "telegram");
  if (!r.ok) return w.visit[r.why];
  await say(esc(fmt(w.visit.added, { work: maskPhones(work.name), time: timeWords(at(day, p.at)) })), appUrl().startsWith("https://") ? [[{ text: w.buttons.programme, url: `${appUrl()}/programmes/${r.id}` }]] : []);
  return null;
}
