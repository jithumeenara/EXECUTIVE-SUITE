import "server-only";
import { notify } from "@/server/notices";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { effectiveEnd } from "@/lib/conflicts";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { ROLES, type Role } from "@/lib/permissions";
import { LINK_REQUEST_MINUTES, lockTelegramChat, telegramRole } from "./links";
import { formatLongDay, formatTime, parseISTDateTime, todayKey } from "@/lib/time";
import { EXTEND_MAX, EXTEND_MIN, helpText, TELEGRAM_MAX, addDays, parseMinutes, pendingExtend, dayKeyboard, formatDay, monthKeyboard, monthLabel, parseCallback, parseCommand, parseDateText, type Callback, type DayLine, type InlineKeyboard } from "@/lib/telegram-format";
import { AuthorizationError } from "@/lib/authz-error";
import { formatDay as formatShortDay } from "@/lib/time";
import { extendProgrammeBy, recordProgrammeHeld, setProgrammeStatus } from "@/server/programme-status";
import { getDayPlan, isBusyId } from "@/server/day-plan";
import { chatViewer, fullWhere } from "@/server/programme-privacy";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { executiveIdsFor } from "@/server/visibility";
import type { BotAction } from "./api";
import { appUrl } from "./outbox";
import { LIVE_EVERY_MS } from "@/lib/live-location";
import { shareLive, type LivePerson } from "@/server/live-location";
import { linkByPhone, linkedDriver } from "./phone-link";
import { recordTestOk, type TestOwner } from "./test-message";
import { tapProgramme, tapTrip } from "./staff-chats";
import { tapStation } from "@/server/station-questions";
import { recordAnswer } from "@/server/prompt-answers";
import { contactLabel } from "@/lib/programme-contacts";
import { oneLine } from "@/lib/schedule-alerts";
import type { TripKeyboard } from "@/lib/staff-message";
import { b, esc, fitLines } from "@/lib/tg-html";
import { accountLang, tgLongDay, type TgLang } from "@/lib/tg-lang";
import { botWords } from "@/lib/bot-words";
import { ml } from "@/i18n/dictionaries/ml";
import { executiveLabel } from "@/lib/executive-label";

// Telegram bot logic (one update in, a list of replies out). Used by the long-polling worker
// (scripts/worker.ts) and by the webhook (/api/telegram/webhook). Every update is untrusted:
// the chat must be a private chat linked to an active account, and permissions are checked
// again on every request, exactly as in the web app.

export const LINK_CODE_MINUTES = 10;
/** How long a chosen month (or an "Other…" tap) waits for the next typed message. */
const PENDING_MINUTES = 15;
const RATE_PER_MINUTE = 30;

export const hashLinkCode = (code: string) => createHash("sha256").update(code).digest("hex");

/** A new one-time link code for this user (older unused codes are removed). Returns the code once. */
export async function newLinkCode(userId: string): Promise<{ code: string; expiresAt: Date }> {
  const code = randomBytes(18).toString("base64url"); // 24 characters
  const expiresAt = new Date(Date.now() + LINK_CODE_MINUTES * 60_000);
  await prisma.$transaction([
    prisma.telegramLinkCode.deleteMany({ where: { userId, usedAt: null } }),
    prisma.telegramLinkCode.create({ data: { codeHash: hashLinkCode(code), userId, expiresAt } }),
  ]);
  return { code, expiresAt };
}

const Chat = z.object({ id: z.number().int(), type: z.string() });
/** A place, or a live location (`live_period`): Telegram sends each new position as an edit of that message. */
const Place = z.object({ latitude: z.number().min(-90).max(90), longitude: z.number().min(-180).max(180), horizontal_accuracy: z.number().min(0).max(100_000).optional(), live_period: z.number().int().optional() });
const From = z.object({ id: z.number().int(), is_bot: z.boolean().optional(), username: z.string().max(64).optional() });
const Update = z.object({
  update_id: z.number().int(),
  message: z
    .object({
      message_id: z.number().int(),
      chat: Chat,
      from: From.optional(),
      text: z.string().max(4096).optional(),
      // "Share my phone number": Telegram sends the sender's own contact with their user_id.
      contact: z.object({ phone_number: z.string().max(32), user_id: z.number().int().optional() }).optional(),
      date: z.number().int().optional(),
      location: Place.optional(),
    })
    .optional(),
  // Only a live location's new positions are read; an edited text does nothing.
  edited_message: z.object({ message_id: z.number().int(), chat: Chat, from: From.optional(), date: z.number().int(), edit_date: z.number().int().optional(), location: Place.optional() }).optional(),
  callback_query: z
    .object({
      id: z.string().max(100),
      from: From,
      data: z.string().max(64).optional(),
      message: z.object({ message_id: z.number().int(), chat: Chat, date: z.number().int().optional() }).optional(),
    })
    .optional(),
});

const recent = new Map<string, number[]>();
function rateLimited(chatId: string): boolean {
  const now = Date.now();
  const list = (recent.get(chatId) ?? []).filter((t) => now - t < 60_000);
  list.push(now);
  recent.set(chatId, list);
  if (recent.size > 5000) recent.clear();
  return list.length > RATE_PER_MINUTE;
}

/** New positions come every few seconds: one in LIVE_EVERY_MS is read, the end of the sharing always. */
const lastPosition = new Map<string, number>();
function tooSoon(chatId: string): boolean {
  const now = Date.now();
  if (now - (lastPosition.get(chatId) ?? 0) < LIVE_EVERY_MS) return true;
  if (lastPosition.size > 5000) lastPosition.clear();
  lastPosition.set(chatId, now);
  return false;
}

/** What the bot says, in the person's language. */
const words = (lang: TgLang) => botWords(lang, LINK_REQUEST_MINUTES);
/** Somebody the bot does not know yet is answered in both languages. */
const ANYONE = words("both");

/** A one-tap reply keyboard that shares the person's own phone number. */
const sharePhone = (lang: TgLang) => ({ keyboard: [[{ text: words(lang).sharePhone, request_contact: true }]], one_time_keyboard: true, resize_keyboard: true });
const NO_KEYBOARD = { remove_keyboard: true };
/** The programme buttons a staff chat has: over, or so many minutes longer. */
const STAFF_MINUTES = { done: null, x15: 15, x30: 30, x45: 45 } as const;

type Linked = { linkId: string; pendingMonth: string | null; user: { id: string; name: string; role: Role; lang: TgLang } };

/** The linked, active account for this chat and Telegram user; or a reason to refuse. */
async function linkedUser(chatId: string, telegramUserId: string): Promise<Linked | { refuse: string }> {
  const link = await prisma.telegramLink.findUnique({
    where: { chatId },
    include: { user: { select: { id: true, name: true, role: true, banned: true, twoFactorEnabled: true, locale: true, telegramLanguage: true } } },
  });
  if (!link || link.telegramUserId !== telegramUserId) return { refuse: ANYONE.notLinked };
  const lang = accountLang(link.user);
  const validRole = (ROLES as readonly string[]).includes(link.user.role ?? "");
  if (link.user.banned || !validRole) return { refuse: words(lang).cannotUseBot };
  const role = telegramRole(link.user, await getTwoFactorPolicy());
  if (!role) return { refuse: words(lang).twoStepFirst };
  const fresh = link.pendingAt && Date.now() - link.pendingAt.getTime() < PENDING_MINUTES * 60_000;
  return { linkId: link.id, pendingMonth: fresh ? link.pendingMonth : null, user: { id: link.user.id, name: link.user.name, role, lang } };
}

/** One day's programmes for every executive this person may see, as plain text. */
export async function dayMessage(user: { id: string; role: Role; lang?: TgLang }, dateKey: string): Promise<string> {
  const lang = user.lang ?? "en";
  const ids = await executiveIdsFor(user);
  const executives = await prisma.executive.findMany({
    where: { active: true, ...(ids === null ? {} : { id: { in: ids } }) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, designation: true, defaultBufferMinutes: true },
  });
  const noon = parseISTDateTime(`${dateKey}T12:00`)!;
  const label = lang === "en" ? formatLongDay(noon) : tgLongDay(noon, lang);
  if (executives.length === 0) return `${b(`📅 ${label}`)}\n\n${words(lang).noExecutive}`;
  const sections = [];
  for (const e of executives) {
    const plan = await getDayPlan(e, dateKey, chatViewer(user, lang));
    const lines: DayLine[] = plan.programmes.map((p) => {
      const gap = plan.analysis.gaps.find((g) => g.fromId === p.id);
      return {
        start: formatTime(p.officialStart),
        end: formatTime(effectiveEnd(p)),
        title: p.title,
        venue: p.venue?.name ?? null,
        status: lang === "en" ? PROGRAMME_STATUS[p.status].label : lang === "ml" ? ml.status[p.status] : `${ml.status[p.status]} · ${PROGRAMME_STATUS[p.status].label}`,
        cancelled: p.status === "CANCELLED" || p.status === "POSTPONED",
        lateMinutes: ["DRAFT", "PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status) ? (plan.analysis.forecast[p.id]?.lateMinutes ?? 0) : 0,
        leaveBy: gap?.leaveBy && gap.travelMinutes ? formatTime(gap.leaveBy) : null,
        clash: gap?.status === "conflict",
      };
    });
    sections.push({ executive: user.role === "executive" && executives.length === 1 ? null : executiveLabel(e), lines });
  }
  return formatDay(label, sections, lang);
}

/** A programme this person may see and that can still run over (for the "Other…" prompt); null otherwise. */
async function runningProgramme(user: { id: string; role: Role }, id: string): Promise<{ title: string } | null> {
  const ids = await executiveIdsFor(user);
  return prisma.programme.findFirst({
    where: { id, status: { notIn: ["COMPLETED", "CANCELLED", "POSTPONED"] }, ...(ids === null ? {} : { executiveId: { in: ids } }), AND: [fullWhere(user)] },
    select: { title: true },
  });
}

/** The next programme (today, else the next day that has one within a week) for each executive this person may see. */
export async function nextMessage(user: { id: string; role: Role; lang?: TgLang }, now = new Date()): Promise<string> {
  const w = words(user.lang ?? "en");
  const ids = await executiveIdsFor(user);
  const executives = await prisma.executive.findMany({
    where: { active: true, ...(ids === null ? {} : { id: { in: ids } }) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, designation: true, defaultBufferMinutes: true },
  });
  if (executives.length === 0) return w.noExecutive;
  const out: string[] = [];
  for (const e of executives) {
    let line = `${executives.length > 1 || user.role !== "executive" ? `${b(`👤 ${executiveLabel(e)}`)}\n` : ""}${w.next.nothing}`;
    for (let d = 0; d < 7; d++) {
      const plan = await getDayPlan(e, addDays(todayKey(), d), chatViewer(user, user.lang ?? "en"));
      // A "Busy" programme has nothing to show but its time: the next one is the next one they may see.
      const next = plan.analysis.programmes.find((p) => !isBusyId(p.id) && p.start > now && (p.status === "PLANNED" || p.status === "CONFIRMED" || p.status === "DRAFT"));
      if (!next) continue;
      const gap = plan.analysis.gaps.find((g) => g.toId === next.id);
      const journey = plan.journeys.find((j) => j.toProgrammeId === next.id && j.segments.length > 0);
      // Between programmes: the shared rule (gap.leaveBy). Before the day's first one: its planned leg.
      const leave = gap ? gap.leaveBy : (journey?.segments[0]?.departAt ?? null);
      const f = plan.analysis.forecast[next.id];
      // Names only: phone numbers stay in the app (one tap to call there).
      const people = await prisma.programmeContact.findMany({ where: { programmeId: next.id }, orderBy: { position: "asc" }, select: { name: true, role: true, phoneSealed: true } });
      line = [
        executives.length > 1 || user.role !== "executive" ? b(`👤 ${executiveLabel(e)}`) : null,
        w.next.label(oneLine(next.title).slice(0, 200)),
        `🕐 ${d === 0 ? w.next.today : formatShortDay(next.start)}, ${formatTime(next.start)}–${formatTime(effectiveEnd(next))}`,
        next.venueName ? `📍 ${esc(next.venueName)}` : null,
        gap?.status === "conflict" ? w.next.clash : leave && leave > now ? w.next.leaveBy(formatTime(leave)) : null,
        f && f.lateMinutes > 0 ? w.next.startsAbout(formatTime(f.start)) : null,
        people.length > 0 ? `📞 ${esc(contactNames(people, w.next.more))}${people.some((c) => c.phoneSealed) ? `\n${w.next.callFromApp} ${appUrl()}/programmes/${next.id}` : ""}` : null,
      ]
        .filter(Boolean)
        .join("\n");
      break;
    }
    out.push(line);
  }
  return fitLines(out.join("\n\n").split("\n"), TELEGRAM_MAX, "…");
}

/** "K. Menon (Organiser), Reception +1 more": one line, at most three names, each cut to 60 characters. */
function contactNames(people: { name: string; role: string | null }[], more: (n: number) => string): string {
  const one = (c: { name: string; role: string | null }) => {
    const t = contactLabel(c).replace(/\s+/g, " ").trim();
    return t.length > 60 ? `${t.slice(0, 59)}…` : t;
  };
  const shown = people.slice(0, 3).map(one).join(", ");
  return people.length > 3 ? `${shown} ${more(people.length - 3)}` : shown;
}

/** A trip they drive, or "is it over?" where they are. Null: not a button of theirs. */
async function staffTap(driverId: string, choice: Callback | null, chatId: string, messageId: number, callbackId: string, askedAt: Date | null): Promise<BotAction[] | null> {
  if (choice?.kind === "station") {
    const s = await tapStation({ driverId }, choice.verb, choice.segmentId, choice.expected, askedAt);
    // Not theirs as staff: somebody who also has an office account may answer as that.
    if (s.notYours) return null;
    return [...(s.text ? [edit(chatId, messageId, s.text)] : []), { method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: s.note, show_alert: s.alert } }];
  }
  const r =
    choice?.kind === "trip"
      ? await tapTrip(driverId, choice.end, choice.journeyId)
      : choice?.kind === "programme" && choice.verb in STAFF_MINUTES
        ? await tapProgramme(driverId, choice.programmeId, STAFF_MINUTES[choice.verb as keyof typeof STAFF_MINUTES], choice.fromEnd)
        : null;
  if (r?.saved && choice) {
    const who = { userId: null, driverId };
    if (choice.kind === "trip") await recordAnswer({ kind: choice.end, askedAt, who, journeyId: choice.journeyId });
    else if (choice.kind === "programme") await recordAnswer({ kind: "over", askedAt, who, programmeId: choice.programmeId });
  }
  return r && [...(r.message ? [edit(chatId, messageId, r.message.text, r.message.keyboard)] : []), { method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: r.note.slice(0, 190), show_alert: r.alert } }];
}

/** A programme title as one line (the words escape it: messages are HTML). */
const titled = (title: string) => oneLine(title).slice(0, 200);

/** A button on a start/finish question: the same rules as the web, as the linked person. */
async function programmeButton(user: Linked["user"], choice: Extract<Callback, { kind: "programme" }>, chatId: string, messageId: number, callbackId: string, askedAt: Date | null): Promise<BotAction[]> {
  const at = formatTime(new Date());
  const w = words(user.lang);
  const answered = () => recordAnswer({ kind: choice.verb === "start" ? "start" : "over", askedAt, who: { userId: user.id, driverId: null }, programmeId: choice.programmeId });
  try {
    if (choice.verb === "x15" || choice.verb === "x30" || choice.verb === "x45") {
      const minutes = Number(choice.verb.slice(1));
      if (!choice.fromEnd) return [{ method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: w.oldButton } }];
      const r = await extendProgrammeBy(user, choice.programmeId, minutes, { channel: "telegram", fromEnd: choice.fromEnd });
      if (r.changed) await answered();
      if (!r.changed) return [edit(chatId, messageId, w.alreadyLonger(titled(r.title), r.expectedEnd)), { method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: w.alreadyDone } }];
      return [edit(chatId, messageId, w.madeLonger(titled(r.title), minutes, r.expectedEnd, user.name, at)), { method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: w.saved } }];
    }
    if (choice.verb === "xoth") return [{ method: "answerCallbackQuery", params: { callback_query_id: callbackId } }]; // handled in handleUpdate
    const r =
      choice.verb === "held"
        ? await recordProgrammeHeld(user, choice.programmeId, { channel: "telegram" })
        : await setProgrammeStatus(user, choice.programmeId, choice.verb === "start" ? "ONGOING" : "COMPLETED", { channel: "telegram" });
    if (r.result === "changed") await answered();
    const text = r.result === "changed" ? w.changed(titled(r.title), w.done[choice.verb], user.name, at) : w.alreadyStatus(titled(r.title), ml.status[r.current], PROGRAMME_STATUS[r.current].label.toLowerCase());
    return [edit(chatId, messageId, text), { method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: r.result === "changed" ? w.saved : w.alreadyDone } }];
  } catch (err) {
    const msg = err instanceof AuthorizationError ? err.message : w.couldNotSave;
    if (!(err instanceof AuthorizationError)) console.error("Telegram button failed:", err instanceof Error ? err.message : err);
    return [{ method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: msg.slice(0, 190), show_alert: true } }];
  }
}

// Replies are HTML (src/lib/tg-html.ts): everything people typed in them is escaped. parse_mode is
// set here too because the webhook gives the first reply straight back to Telegram.
const send = (chatId: string, text: string, reply_markup?: InlineKeyboard | ReturnType<typeof sharePhone> | typeof NO_KEYBOARD): BotAction => ({ method: "sendMessage", params: { chat_id: chatId, text, parse_mode: "HTML", reply_markup, link_preview_options: { is_disabled: true } } });
const edit = (chatId: string, messageId: number, text: string, reply_markup?: InlineKeyboard | TripKeyboard): BotAction => ({ method: "editMessageText", params: { chat_id: chatId, message_id: messageId, text, parse_mode: "HTML", reply_markup } });

/**
 * What the chat waits for next, kept in pendingMonth (expires after PENDING_MINUTES): a month
 * "YYYY-MM" after "Which month?", or "x:<programme>:<end tag>" after "Other…" (minutes to add).
 */
async function setPending(linkId: string, month: string | null) {
  await prisma.telegramLink.update({ where: { id: linkId }, data: { pendingMonth: month, pendingAt: month ? new Date() : null } });
}

/** Handles one Telegram update and returns the replies (it sends nothing itself). */
/** A shared place or live location from a linked chat: staff without a login, or an account. */
async function position(m: { message_id: number; chat: { id: number }; from: { id: number }; date?: number; edit_date?: number; location: z.infer<typeof Place> }, edit: boolean): Promise<BotAction[]> {
  const chatId = String(m.chat.id);
  const asDriver = await linkedDriver(chatId, String(m.from.id));
  let who: LivePerson;
  let lang: TgLang = asDriver?.lang ?? "both";
  if (asDriver) who = { driverId: asDriver.driver.id, userId: null };
  else {
    const user = await linkedUser(chatId, String(m.from.id));
    if ("refuse" in user) return edit ? [] : [send(chatId, user.refuse)];
    lang = user.user.lang;
    // Somebody with a staff row is put on a day by that row, also when they work as a PA or Admin.
    const staff = await prisma.driver.findUnique({ where: { userId: user.user.id }, select: { id: true } });
    who = staff ? { driverId: staff.id, userId: null } : { driverId: null, userId: user.user.id };
  }
  const sentAt = m.date ? new Date(m.date * 1000) : new Date();
  const { latitude, longitude, horizontal_accuracy: accuracy, live_period: period } = m.location;
  const answer = await shareLive(who, { lang, chatId, messageId: m.message_id, sentAt, at: m.edit_date ? new Date(m.edit_date * 1000) : sentAt, latitude, longitude, accuracy, period, edit });
  return answer ? [send(chatId, answer)] : [];
}

/** "I got it" under a test message: recorded, and the message says so (no button any more). */
async function testOk(owner: TestOwner, actorId: string | null, name: string, lang: TgLang, chatId: string, messageId: number, callbackId: string): Promise<BotAction[]> {
  await recordTestOk(owner, actorId, name);
  const w = words(lang);
  return [edit(chatId, messageId, w.testReceived(name)), { method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: w.testThanks } }];
}

export async function handleUpdate(raw: unknown): Promise<BotAction[]> {
  const parsed = Update.safeParse(raw);
  if (!parsed.success) return [];
  const { message, edited_message: edited, callback_query: cb } = parsed.data;

  if (cb) {
    const answer: BotAction = { method: "answerCallbackQuery", params: { callback_query_id: cb.id } };
    if (!cb.message || cb.message.chat.type !== "private" || cb.from.is_bot) return [answer];
    const chatId = String(cb.message.chat.id);
    if (rateLimited(chatId)) return [answer];
    const choice = parseCallback(cb.data);
    const messageId = cb.message.message_id;
    const askedAt = cb.message.date ? new Date(cb.message.date * 1000) : null;
    // A staff chat has two kinds of buttons: a trip they drive, and "is it over?". It opens nothing else.
    const asDriver = await linkedDriver(chatId, String(cb.from.id));
    if (asDriver && choice?.kind === "testOk") return testOk({ driverId: asDriver.driver.id }, null, asDriver.driver.name, asDriver.lang, chatId, messageId, cb.id);
    if (asDriver) return (await staffTap(asDriver.driver.id, choice, chatId, messageId, cb.id, askedAt)) ?? [{ method: "answerCallbackQuery", params: { callback_query_id: cb.id, text: words(asDriver.lang).oldButton } }];
    const who = await linkedUser(chatId, String(cb.from.id));
    if ("refuse" in who) return [send(chatId, who.refuse), answer];
    // A driver who works as a PA or Admin has both kinds of buttons in this one chat.
    const staff = await prisma.driver.findUnique({ where: { userId: who.user.id }, select: { id: true } });
    if (choice?.kind === "testOk") return testOk({ userId: who.user.id, driverId: staff?.id }, who.user.id, who.user.name, who.user.lang, chatId, messageId, cb.id);
    const tapped = staff && (await staffTap(staff.id, choice, chatId, messageId, cb.id, askedAt));
    if (tapped) return tapped;
    const w = words(who.user.lang);
    if (!choice || choice.kind === "trip") return [{ method: "answerCallbackQuery", params: { callback_query_id: cb.id, text: w.oldButtonSchedule } }];
    if (choice.kind === "programme" && choice.verb === "xoth") {
      // The minutes come as the next message; the end tag keeps "only the first answer counts".
      // Checked now too, so the prompt can name the programme and a stale button says so at once.
      if (!choice.fromEnd) return [{ method: "answerCallbackQuery", params: { callback_query_id: cb.id, text: w.oldButton } }];
      const target = await runningProgramme(who.user, choice.programmeId);
      if (!target) return [{ method: "answerCallbackQuery", params: { callback_query_id: cb.id, text: w.finishedNotYours, show_alert: true } }];
      await setPending(who.linkId, `x:${choice.programmeId}:${Math.floor(choice.fromEnd.getTime() / 60_000).toString(36)}`);
      return [send(chatId, w.howManyMore(oneLine(target.title).slice(0, 80), EXTEND_MIN, EXTEND_MAX)), answer];
    }
    if (choice.kind === "programme") return programmeButton(who.user, choice, chatId, messageId, cb.id, askedAt);
    if (choice.kind === "station") {
      const s = await tapStation({ user: who.user, lang: who.user.lang }, choice.verb, choice.segmentId, choice.expected, askedAt);
      return [...(s.text ? [edit(chatId, messageId, s.text)] : []), { method: "answerCallbackQuery", params: { callback_query_id: cb.id, text: s.note, show_alert: s.alert } }];
    }
    if (choice.kind === "months") {
      await setPending(who.linkId, null);
      return [edit(chatId, messageId, w.whichMonth, monthKeyboard(todayKey(), 12, who.user.lang)), answer];
    }
    if (choice.kind === "month") {
      await setPending(who.linkId, choice.month);
      return [edit(chatId, messageId, w.whichDate(monthLabel(choice.month, true, who.user.lang)), dayKeyboard(choice.month, who.user.lang)), answer];
    }
    await setPending(who.linkId, null);
    const back: InlineKeyboard = { inline_keyboard: [[{ text: w.otherDate, callback_data: `m:${choice.date.slice(0, 7)}` }, { text: w.months, callback_data: "months" }]] };
    return [edit(chatId, messageId, await dayMessage(who.user, choice.date), back), answer];
  }

  if (edited) {
    const { location, from } = edited;
    if (!location || !from || from.is_bot || edited.chat.type !== "private") return [];
    if (location.live_period ? tooSoon(String(edited.chat.id)) : rateLimited(String(edited.chat.id))) return [];
    return position({ ...edited, from, location }, true);
  }

  if (!message || message.chat.type !== "private" || !message.from || message.from.is_bot) return [];
  const chatId = String(message.chat.id);
  const telegramUserId = String(message.from.id);
  if (rateLimited(chatId)) return [];

  if (message.contact) {
    // Anything but the very next typed message clears a waiting month or "Other…".
    await prisma.telegramLink.updateMany({ where: { chatId, pendingMonth: { not: null } }, data: { pendingMonth: null, pendingAt: null } });
    const r = await linkByPhone({ chatId, telegramUserId, contactUserId: message.contact.user_id, phone: message.contact.phone_number, username: message.from.username ?? null });
    if (!r.ok) return [send(chatId, ANYONE.phoneRefused[r.reason], r.reason === "not-own" ? sharePhone("both") : NO_KEYBOARD)];
    if (r.kind === "request") return [send(chatId, ANYONE.phoneRequest, NO_KEYBOARD)];
    // Now linked as staff: their own language from here on.
    const w = words((await linkedDriver(chatId, telegramUserId))?.lang ?? "both");
    return [send(chatId, `${w.linkedAs(r.name)}\n\n${r.confirm ? w.officeDriver : w.driverHelp}`, NO_KEYBOARD)];
  }
  if (message.location) return position({ ...message, from: message.from, location: message.location }, false);
  if (!message.text) return [];
  const command = parseCommand(message.text);

  // Staff without a login (drivers and others): linked chats only receive messages.
  const asDriver = await linkedDriver(chatId, telegramUserId);
  if (asDriver) {
    if (command.kind === "unlink") {
      await prisma.$transaction(async (tx) => {
        await tx.driverTelegramLink.deleteMany({ where: { id: asDriver.linkId } });
        await audit(tx, { actorId: null, action: "driver.telegram", entityType: "driver", entityId: asDriver.driver.id, summary: `${asDriver.driver.name} unlinked Telegram (from the bot)` });
      });
      return [send(chatId, words(asDriver.lang).unlinkedStaff)];
    }
    if (command.kind !== "start" || !command.code) return [send(chatId, `${words(asDriver.lang).hello(asDriver.driver.name)}\n\n${words(asDriver.lang).driverHelp}`)];
  }

  if (command.kind === "start") {
    if (!command.code) {
      const who = await linkedUser(chatId, telegramUserId);
      return [send(chatId, "refuse" in who ? who.refuse : helpText(who.user.lang), "refuse" in who && who.refuse === ANYONE.notLinked ? sharePhone("both") : undefined)];
    }
    const row = await prisma.telegramLinkCode.findUnique({ where: { codeHash: hashLinkCode(command.code) }, include: { user: { select: { id: true, name: true, banned: true, locale: true, telegramLanguage: true } } } });
    if (!row || row.usedAt || row.expiresAt < new Date() || row.user.banned) {
      return [send(chatId, ANYONE.linkExpired)];
    }
    const username = message.from.username ?? null;
    const claimed = await prisma.$transaction(async (tx) => {
      await lockTelegramChat(tx, chatId);
      const used = await tx.telegramLinkCode.updateMany({ where: { codeHash: row.codeHash, usedAt: null }, data: { usedAt: new Date() } });
      if (used.count === 0) return false;
      await tx.telegramLinkRequest.deleteMany({ where: { userId: row.userId } });
      // One chat per person and one person per chat: a new link replaces older ones.
      await tx.telegramLink.deleteMany({ where: { OR: [{ userId: row.userId }, { chatId }] } });
      await tx.driverTelegramLink.deleteMany({ where: { OR: [{ chatId }, { driver: { userId: row.userId } }] } });
      await tx.telegramLink.create({ data: { userId: row.userId, chatId, telegramUserId, username } });
      await audit(tx, { actorId: row.userId, action: "telegram.link", entityType: "user", entityId: row.userId, summary: `Linked Telegram${username ? ` (@${username})` : ""}` });
      // A bell notice in the app too, so a link the person did not make is noticed.
      // Not forwarded to Telegram (telegramAttempts at the limit): it is meant for the app.
      await notify(tx, [row.userId], {
        kind: "security.telegram_linked",
        severity: "info",
        href: "/settings/telegram",
        forward: false,
        say: (t) => ({ title: `${t.messages.security.telegramLinked}${username ? ` (@${username})` : ""}`, body: t.messages.security.telegramLinkedBody }),
      });
      return true;
    });
    const lang = accountLang(row.user);
    if (!claimed) return [send(chatId, words(lang).linkUsed)];
    return [send(chatId, `${words(lang).linkedToSuite(row.user.name)}\n\n${helpText(lang)}`)];
  }

  const who = await linkedUser(chatId, telegramUserId);
  if ("refuse" in who) return [send(chatId, who.refuse)];
  const w = words(who.user.lang);
  const today = todayKey();
  const extend = pendingExtend(who.pendingMonth);
  // A waiting "Other…" lasts for the very next message only: a later number must never be taken as minutes.
  if (extend) await setPending(who.linkId, null);

  switch (command.kind) {
    case "unlink":
      await prisma.$transaction(async (tx) => {
        await tx.telegramLink.delete({ where: { id: who.linkId } });
        await audit(tx, { actorId: who.user.id, action: "telegram.unlink", entityType: "user", entityId: who.user.id, summary: "Unlinked Telegram (from the bot)" });
      });
      return [send(chatId, w.unlinkedAccount)];
    case "help":
      return [send(chatId, helpText(who.user.lang))];
    case "schedule":
      await setPending(who.linkId, null);
      return [send(chatId, w.whichMonth, monthKeyboard(today, 12, who.user.lang))];
    case "today":
      return [send(chatId, await dayMessage(who.user, today))];
    case "tomorrow":
      return [send(chatId, await dayMessage(who.user, addDays(today, 1)))];
    case "next":
      return [send(chatId, await nextMessage(who.user))];
    case "text": {
      if (extend) {
        const minutes = parseMinutes(command.text);
        if (minutes === null || minutes < EXTEND_MIN || minutes > EXTEND_MAX) return [send(chatId, w.notMinutes(EXTEND_MIN, EXTEND_MAX))];
        try {
          const r = await extendProgrammeBy(who.user, extend.programmeId, minutes, { channel: "telegram", fromEnd: extend.fromEnd });
          if (!r.changed) return [send(chatId, w.alreadyLonger(titled(r.title), r.expectedEnd))];
          return [send(chatId, w.madeLonger(titled(r.title), minutes, r.expectedEnd, who.user.name, formatTime(new Date())))];
        } catch (err) {
          if (!(err instanceof AuthorizationError)) console.error("Telegram extend failed:", err instanceof Error ? err.message : err);
          return [send(chatId, err instanceof AuthorizationError ? esc(err.message) : w.couldNotSave)];
        }
      }
      const month = who.pendingMonth && /^\d{4}-\d{2}$/.test(who.pendingMonth) ? who.pendingMonth : null;
      const date = parseDateText(command.text, today, month);
      if (!date) return [send(chatId, `${w.notUnderstood}\n\n${helpText(who.user.lang)}`)];
      if (who.pendingMonth) await setPending(who.linkId, null);
      return [send(chatId, await dayMessage(who.user, date))];
    }
  }
}
