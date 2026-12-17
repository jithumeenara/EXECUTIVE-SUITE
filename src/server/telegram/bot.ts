import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { effectiveEnd } from "@/lib/conflicts";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { ROLES, type Role } from "@/lib/permissions";
import { LINK_REQUEST_MINUTES, lockTelegramChat, telegramRole } from "./links";
import { formatLongDay, formatTime, parseISTDateTime, todayKey } from "@/lib/time";
import { EXTEND_MAX, EXTEND_MIN, HELP_TEXT, TELEGRAM_MAX, addDays, parseMinutes, pendingExtend, dayKeyboard, formatDay, monthKeyboard, monthLabel, parseCallback, parseCommand, parseDateText, type Callback, type DayLine, type InlineKeyboard } from "@/lib/telegram-format";
import { AuthorizationError } from "@/lib/authz-error";
import { formatDay as formatShortDay } from "@/lib/time";
import { extendProgrammeBy, recordProgrammeHeld, setProgrammeStatus } from "@/server/programme-status";
import { getDayPlan } from "@/server/day-plan";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { executiveIdsFor } from "@/server/visibility";
import type { BotAction } from "./api";
import { appUrl } from "./outbox";
import { linkByPhone, linkedDriver, type PhoneLinkResult } from "./phone-link";
import { tapProgramme, tapTrip } from "./staff-chats";
import { contactLabel } from "@/lib/programme-contacts";
import { oneLine } from "@/lib/schedule-alerts";
import type { TripKeyboard } from "@/lib/staff-message";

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
    })
    .optional(),
  callback_query: z
    .object({
      id: z.string().max(100),
      from: From,
      data: z.string().max(64).optional(),
      message: z.object({ message_id: z.number().int(), chat: Chat }).optional(),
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

const NOT_LINKED = "This chat is not linked to Executive Suite. Tap “Share my phone number” below (your office must have your number in the app), or open the app → Settings → Telegram and tap “Link Telegram”.";

/** A one-tap reply keyboard that shares the person's own phone number. */
const SHARE_PHONE = { keyboard: [[{ text: "📱 Share my phone number", request_contact: true }]], one_time_keyboard: true, resize_keyboard: true };
const NO_KEYBOARD = { remove_keyboard: true };
const DRIVER_HELP = "You are linked to Executive Suite. The days you go along and the trips you drive will come here, and you are asked when a programme is over. Send /unlink to stop.\n\nനിങ്ങൾ കൂടെ പോകുന്ന ദിവസങ്ങളും ഓടിക്കുന്ന യാത്രകളും ഇവിടെ വരും; പരിപാടി കഴിഞ്ഞോ എന്നും ചോദിക്കും. നിർത്താൻ /unlink അയയ്ക്കുക.";
/** The programme buttons a staff chat has: over, or so many minutes longer. */
const STAFF_MINUTES = { done: null, x15: 15, x30: 30, x45: 45 } as const;
const OLD_BUTTON = "ഈ ബട്ടൺ ഇപ്പോൾ പ്രവർത്തിക്കില്ല. · That button is no longer valid.";

const PHONE_REQUEST = `Almost done. If this number belongs to an Executive Suite account, open the app → Settings → Telegram and confirm with your password within ${LINK_REQUEST_MINUTES} minutes.`;

const PHONE_REFUSED: Record<Exclude<PhoneLinkResult, { ok: true }>["reason"], string> = {
  "not-own": "Please use the “Share my phone number” button: only your own number can link this chat.",
  unknown: "This number is not in Executive Suite yet. Ask your office to add it to your staff record, then share it again.",
  several: "This number is saved for more than one person. Ask your office to correct it, then share it again.",
  "not-allowed": "This account cannot use Telegram now (blocked, or two-step verification is needed first). Ask your administrator.",
  "too-many": "Too many tries. Please wait an hour and try again.",
};

type Linked = { linkId: string; pendingMonth: string | null; user: { id: string; name: string; role: Role } };

/** The linked, active account for this chat and Telegram user; or a reason to refuse. */
async function linkedUser(chatId: string, telegramUserId: string): Promise<Linked | { refuse: string }> {
  const link = await prisma.telegramLink.findUnique({
    where: { chatId },
    include: { user: { select: { id: true, name: true, role: true, banned: true, twoFactorEnabled: true } } },
  });
  if (!link || link.telegramUserId !== telegramUserId) return { refuse: NOT_LINKED };
  const validRole = (ROLES as readonly string[]).includes(link.user.role ?? "");
  if (link.user.banned || !validRole) return { refuse: "This account cannot use the bot. Ask your administrator." };
  const role = telegramRole(link.user, await getTwoFactorPolicy());
  if (!role) return { refuse: "Turn on two-step verification in the app first (Settings → Sign-in and security)." };
  const fresh = link.pendingAt && Date.now() - link.pendingAt.getTime() < PENDING_MINUTES * 60_000;
  return { linkId: link.id, pendingMonth: fresh ? link.pendingMonth : null, user: { id: link.user.id, name: link.user.name, role } };
}

/** One day's programmes for every executive this person may see, as plain text. */
export async function dayMessage(user: { id: string; role: Role }, dateKey: string): Promise<string> {
  const ids = await executiveIdsFor(user);
  const executives = await prisma.executive.findMany({
    where: { active: true, ...(ids === null ? {} : { id: { in: ids } }) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, defaultBufferMinutes: true },
  });
  const label = formatLongDay(parseISTDateTime(`${dateKey}T12:00`)!);
  if (executives.length === 0) return `${label}\n\nNo executive is assigned to you yet.`;
  const sections = [];
  for (const e of executives) {
    const plan = await getDayPlan(e, dateKey);
    const lines: DayLine[] = plan.programmes.map((p) => {
      const gap = plan.analysis.gaps.find((g) => g.fromId === p.id);
      return {
        start: formatTime(p.officialStart),
        end: formatTime(effectiveEnd(p)),
        title: p.title,
        venue: p.venue?.name ?? null,
        status: PROGRAMME_STATUS[p.status].label,
        cancelled: p.status === "CANCELLED" || p.status === "POSTPONED",
        lateMinutes: ["DRAFT", "PLANNED", "CONFIRMED", "EN_ROUTE"].includes(p.status) ? (plan.analysis.forecast[p.id]?.lateMinutes ?? 0) : 0,
        leaveBy: gap?.leaveBy && gap.travelMinutes ? formatTime(gap.leaveBy) : null,
        clash: gap?.status === "conflict",
      };
    });
    sections.push({ executive: user.role === "executive" && executives.length === 1 ? null : e.name, lines });
  }
  return formatDay(label, sections);
}

/** A programme this person may see and that can still run over (for the "Other…" prompt); null otherwise. */
async function runningProgramme(user: { id: string; role: Role }, id: string): Promise<{ title: string } | null> {
  const ids = await executiveIdsFor(user);
  return prisma.programme.findFirst({
    where: { id, status: { notIn: ["COMPLETED", "CANCELLED", "POSTPONED"] }, ...(ids === null ? {} : { executiveId: { in: ids } }) },
    select: { title: true },
  });
}

/** The next programme (today, else the next day that has one within a week) for each executive this person may see. */
export async function nextMessage(user: { id: string; role: Role }, now = new Date()): Promise<string> {
  const ids = await executiveIdsFor(user);
  const executives = await prisma.executive.findMany({
    where: { active: true, ...(ids === null ? {} : { id: { in: ids } }) },
    orderBy: { name: "asc" },
    select: { id: true, name: true, defaultBufferMinutes: true },
  });
  if (executives.length === 0) return "No executive is assigned to you yet.";
  const out: string[] = [];
  for (const e of executives) {
    let line = `${executives.length > 1 || user.role !== "executive" ? `${e.name}: ` : ""}nothing in the next 7 days.`;
    for (let d = 0; d < 7; d++) {
      const plan = await getDayPlan(e, addDays(todayKey(), d));
      const next = plan.analysis.programmes.find((p) => p.start > now && (p.status === "PLANNED" || p.status === "CONFIRMED" || p.status === "DRAFT"));
      if (!next) continue;
      const gap = plan.analysis.gaps.find((g) => g.toId === next.id);
      const journey = plan.journeys.find((j) => j.toProgrammeId === next.id && j.segments.length > 0);
      // Between programmes: the shared rule (gap.leaveBy). Before the day's first one: its planned leg.
      const leave = gap ? gap.leaveBy : (journey?.segments[0]?.departAt ?? null);
      const f = plan.analysis.forecast[next.id];
      // Names only: phone numbers stay in the app (one tap to call there).
      const people = await prisma.programmeContact.findMany({ where: { programmeId: next.id }, orderBy: { position: "asc" }, select: { name: true, role: true, phoneSealed: true } });
      line = [
        `${executives.length > 1 || user.role !== "executive" ? `${e.name}\n` : ""}Next: ${next.title}`,
        `${d === 0 ? "Today" : formatShortDay(next.start)}, ${formatTime(next.start)}–${formatTime(effectiveEnd(next))}${next.venueName ? ` · ${next.venueName}` : ""}`,
        gap?.status === "conflict" ? "⚠️ Clash: not enough time to get there." : leave && leave > now ? `Leave by ${formatTime(leave)}.` : null,
        f && f.lateMinutes > 0 ? `Expected to start about ${formatTime(f.start)}.` : null,
        people.length > 0 ? `📞 ${contactNames(people)}${people.some((c) => c.phoneSealed) ? `\nCall from the app: ${appUrl()}/programmes/${next.id}` : ""}` : null,
      ]
        .filter(Boolean)
        .join("\n");
      break;
    }
    out.push(line);
  }
  const text = out.join("\n\n");
  return text.length <= TELEGRAM_MAX ? text : `${text.slice(0, TELEGRAM_MAX - 40)}\n… (more in the app)`;
}

/** "K. Menon (Organiser), Reception +1 more": one line, at most three names, each cut to 60 characters. */
function contactNames(people: { name: string; role: string | null }[]): string {
  const one = (c: { name: string; role: string | null }) => {
    const t = contactLabel(c).replace(/\s+/g, " ").trim();
    return t.length > 60 ? `${t.slice(0, 59)}…` : t;
  };
  const shown = people.slice(0, 3).map(one).join(", ");
  return people.length > 3 ? `${shown} +${people.length - 3} more` : shown;
}

const VERB_DONE: Record<"start" | "held" | "done", string> = { start: "marked started", held: "recorded as held", done: "marked completed" };

/** A button on a start/finish question: the same rules as the web, as the linked person. */
async function programmeButton(user: Linked["user"], choice: Extract<Callback, { kind: "programme" }>, chatId: string, messageId: number, callbackId: string): Promise<BotAction[]> {
  const at = formatTime(new Date());
  try {
    if (choice.verb === "x15" || choice.verb === "x30" || choice.verb === "x45") {
      const minutes = Number(choice.verb.slice(1));
      if (!choice.fromEnd) return [{ method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: "That button is no longer valid." } }];
      const r = await extendProgrammeBy(user, choice.programmeId, minutes, { channel: "telegram", fromEnd: choice.fromEnd });
      if (!r.changed) return [edit(chatId, messageId, `ℹ️ “${r.title}” was already updated: expected to end ${formatTime(r.expectedEnd)}. Nothing changed.`), { method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: "Already done." } }];
      return [edit(chatId, messageId, `⏱ “${r.title}” runs over: +${minutes} min, expected to end ${formatTime(r.expectedEnd)} (${user.name}, ${at}).`), { method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: "Saved." } }];
    }
    if (choice.verb === "xoth") return [{ method: "answerCallbackQuery", params: { callback_query_id: callbackId } }]; // handled in handleUpdate
    const r =
      choice.verb === "held"
        ? await recordProgrammeHeld(user, choice.programmeId, { channel: "telegram" })
        : await setProgrammeStatus(user, choice.programmeId, choice.verb === "start" ? "ONGOING" : "COMPLETED", { channel: "telegram" });
    const text = r.result === "changed" ? `✅ “${r.title}” ${VERB_DONE[choice.verb]} (${user.name}, ${at}).` : `ℹ️ “${r.title}” is already ${PROGRAMME_STATUS[r.current].label.toLowerCase()}. Nothing changed.`;
    return [edit(chatId, messageId, text), { method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: r.result === "changed" ? "Saved." : "Already done." } }];
  } catch (err) {
    const msg = err instanceof AuthorizationError ? err.message : "Could not save. Open the app and try there.";
    if (!(err instanceof AuthorizationError)) console.error("Telegram button failed:", err instanceof Error ? err.message : err);
    return [{ method: "answerCallbackQuery", params: { callback_query_id: callbackId, text: msg.slice(0, 190), show_alert: true } }];
  }
}

const send = (chatId: string, text: string, reply_markup?: InlineKeyboard | typeof SHARE_PHONE | typeof NO_KEYBOARD): BotAction => ({ method: "sendMessage", params: { chat_id: chatId, text, reply_markup, link_preview_options: { is_disabled: true } } });
const edit = (chatId: string, messageId: number, text: string, reply_markup?: InlineKeyboard | TripKeyboard): BotAction => ({ method: "editMessageText", params: { chat_id: chatId, message_id: messageId, text, reply_markup } });

/**
 * What the chat waits for next, kept in pendingMonth (expires after PENDING_MINUTES): a month
 * "YYYY-MM" after "Which month?", or "x:<programme>:<end tag>" after "Other…" (minutes to add).
 */
async function setPending(linkId: string, month: string | null) {
  await prisma.telegramLink.update({ where: { id: linkId }, data: { pendingMonth: month, pendingAt: month ? new Date() : null } });
}

/** Handles one Telegram update and returns the replies (it sends nothing itself). */
export async function handleUpdate(raw: unknown): Promise<BotAction[]> {
  const parsed = Update.safeParse(raw);
  if (!parsed.success) return [];
  const { message, callback_query: cb } = parsed.data;

  if (cb) {
    const answer: BotAction = { method: "answerCallbackQuery", params: { callback_query_id: cb.id } };
    if (!cb.message || cb.message.chat.type !== "private" || cb.from.is_bot) return [answer];
    const chatId = String(cb.message.chat.id);
    if (rateLimited(chatId)) return [answer];
    const choice = parseCallback(cb.data);
    const messageId = cb.message.message_id;
    // A staff chat has two kinds of buttons: a trip they drive, and "is it over?". It opens nothing else.
    const asDriver = await linkedDriver(chatId, String(cb.from.id));
    if (asDriver) {
      const r =
        choice?.kind === "trip"
          ? await tapTrip(asDriver.driver.id, choice.end, choice.journeyId)
          : choice?.kind === "programme" && choice.verb in STAFF_MINUTES
            ? await tapProgramme(asDriver.driver.id, choice.programmeId, STAFF_MINUTES[choice.verb as keyof typeof STAFF_MINUTES], choice.fromEnd)
            : null;
      if (!r) return [{ method: "answerCallbackQuery", params: { callback_query_id: cb.id, text: OLD_BUTTON } }];
      return [...(r.message ? [edit(chatId, messageId, r.message.text, r.message.keyboard)] : []), { method: "answerCallbackQuery", params: { callback_query_id: cb.id, text: r.note.slice(0, 190), show_alert: r.alert } }];
    }
    const who = await linkedUser(chatId, String(cb.from.id));
    if ("refuse" in who) return [send(chatId, who.refuse), answer];
    if (!choice || choice.kind === "trip") return [{ method: "answerCallbackQuery", params: { callback_query_id: cb.id, text: "That button is no longer valid. Type schedule." } }];
    if (choice.kind === "programme" && choice.verb === "xoth") {
      // The minutes come as the next message; the end tag keeps "only the first answer counts".
      // Checked now too, so the prompt can name the programme and a stale button says so at once.
      if (!choice.fromEnd) return [{ method: "answerCallbackQuery", params: { callback_query_id: cb.id, text: "That button is no longer valid." } }];
      const target = await runningProgramme(who.user, choice.programmeId);
      if (!target) return [{ method: "answerCallbackQuery", params: { callback_query_id: cb.id, text: "This programme has finished or is no longer yours to update.", show_alert: true } }];
      await setPending(who.linkId, `x:${choice.programmeId}:${Math.floor(choice.fromEnd.getTime() / 60_000).toString(36)}`);
      return [send(chatId, `⏱ “${oneLine(target.title).slice(0, 80)}”: how many more minutes? Type a number from ${EXTEND_MIN} to ${EXTEND_MAX}, for example 20.`), answer];
    }
    if (choice.kind === "programme") return programmeButton(who.user, choice, chatId, messageId, cb.id);
    if (choice.kind === "months") {
      await setPending(who.linkId, null);
      return [edit(chatId, messageId, "Which month?", monthKeyboard(todayKey())), answer];
    }
    if (choice.kind === "month") {
      await setPending(who.linkId, choice.month);
      return [edit(chatId, messageId, `Which date in ${monthLabel(choice.month, true)}? Tap a date, or type it (for example 15).`, dayKeyboard(choice.month)), answer];
    }
    await setPending(who.linkId, null);
    const back: InlineKeyboard = { inline_keyboard: [[{ text: "‹ Other date", callback_data: `m:${choice.date.slice(0, 7)}` }, { text: "Months", callback_data: "months" }]] };
    return [edit(chatId, messageId, await dayMessage(who.user, choice.date), back), answer];
  }

  if (!message || message.chat.type !== "private" || !message.from || message.from.is_bot) return [];
  const chatId = String(message.chat.id);
  const telegramUserId = String(message.from.id);
  if (rateLimited(chatId)) return [];

  if (message.contact) {
    // Anything but the very next typed message clears a waiting month or "Other…".
    await prisma.telegramLink.updateMany({ where: { chatId, pendingMonth: { not: null } }, data: { pendingMonth: null, pendingAt: null } });
    const r = await linkByPhone({ chatId, telegramUserId, contactUserId: message.contact.user_id, phone: message.contact.phone_number, username: message.from.username ?? null });
    if (!r.ok) return [send(chatId, PHONE_REFUSED[r.reason], r.reason === "not-own" ? SHARE_PHONE : NO_KEYBOARD)];
    if (r.kind === "request") return [send(chatId, PHONE_REQUEST, NO_KEYBOARD)];
    return [send(chatId, `Linked as ${r.name}. ${DRIVER_HELP}`, NO_KEYBOARD)];
  }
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
      return [send(chatId, "Unlinked. You will get no more messages here.")];
    }
    if (command.kind !== "start" || !command.code) return [send(chatId, `Hello ${asDriver.driver.name}. ${DRIVER_HELP}`)];
  }

  if (command.kind === "start") {
    if (!command.code) {
      const who = await linkedUser(chatId, telegramUserId);
      return [send(chatId, "refuse" in who ? NOT_LINKED : HELP_TEXT, "refuse" in who ? SHARE_PHONE : undefined)];
    }
    const row = await prisma.telegramLinkCode.findUnique({ where: { codeHash: hashLinkCode(command.code) }, include: { user: { select: { id: true, name: true, banned: true } } } });
    if (!row || row.usedAt || row.expiresAt < new Date() || row.user.banned) {
      return [send(chatId, "This link has expired or was already used. Open the app → Settings → Telegram and tap “Link Telegram” again.")];
    }
    const username = message.from.username ?? null;
    const claimed = await prisma.$transaction(async (tx) => {
      await lockTelegramChat(tx, chatId);
      const used = await tx.telegramLinkCode.updateMany({ where: { codeHash: row.codeHash, usedAt: null }, data: { usedAt: new Date() } });
      if (used.count === 0) return false;
      await tx.telegramLinkRequest.deleteMany({ where: { userId: row.userId } });
      // One chat per person and one person per chat: a new link replaces older ones.
      await tx.telegramLink.deleteMany({ where: { OR: [{ userId: row.userId }, { chatId }] } });
      await tx.driverTelegramLink.deleteMany({ where: { chatId } });
      await tx.telegramLink.create({ data: { userId: row.userId, chatId, telegramUserId, username } });
      await audit(tx, { actorId: row.userId, action: "telegram.link", entityType: "user", entityId: row.userId, summary: `Linked Telegram${username ? ` (@${username})` : ""}` });
      // A bell notice in the app too, so a link the person did not make is noticed.
      // Not forwarded to Telegram (telegramAttempts at the limit): it is meant for the app.
      await tx.notification.create({ data: { userId: row.userId, kind: "security.telegram_linked", severity: "info", title: `Telegram linked${username ? ` (@${username})` : ""}`, body: "If this was not you, unlink it in Settings and change your password.", href: "/settings/telegram", telegramAttempts: 99 } });
      return true;
    });
    if (!claimed) return [send(chatId, "This link was already used. Create a new one in the app.")];
    return [send(chatId, `Linked to Executive Suite as ${row.user.name}.\n\n${HELP_TEXT}`)];
  }

  const who = await linkedUser(chatId, telegramUserId);
  if ("refuse" in who) return [send(chatId, who.refuse)];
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
      return [send(chatId, "Unlinked. You will get no more messages here. Link again from the app at any time.")];
    case "help":
      return [send(chatId, HELP_TEXT)];
    case "schedule":
      await setPending(who.linkId, null);
      return [send(chatId, "Which month?", monthKeyboard(today))];
    case "today":
      return [send(chatId, await dayMessage(who.user, today))];
    case "tomorrow":
      return [send(chatId, await dayMessage(who.user, addDays(today, 1)))];
    case "next":
      return [send(chatId, await nextMessage(who.user))];
    case "text": {
      if (extend) {
        const minutes = parseMinutes(command.text);
        if (minutes === null || minutes < EXTEND_MIN || minutes > EXTEND_MAX) return [send(chatId, `Not saved: that is not a number of minutes from ${EXTEND_MIN} to ${EXTEND_MAX}. Tap “Other…” again to try once more.`)];
        try {
          const r = await extendProgrammeBy(who.user, extend.programmeId, minutes, { channel: "telegram", fromEnd: extend.fromEnd });
          if (!r.changed) return [send(chatId, `ℹ️ “${r.title}” was already updated: expected to end ${formatTime(r.expectedEnd)}. Nothing changed.`)];
          return [send(chatId, `⏱ “${r.title}” runs over: +${minutes} min, expected to end ${formatTime(r.expectedEnd)} (${who.user.name}, ${formatTime(new Date())}).`)];
        } catch (err) {
          if (!(err instanceof AuthorizationError)) console.error("Telegram extend failed:", err instanceof Error ? err.message : err);
          return [send(chatId, err instanceof AuthorizationError ? err.message : "Could not save. Open the app and try there.")];
        }
      }
      const month = who.pendingMonth && /^\d{4}-\d{2}$/.test(who.pendingMonth) ? who.pendingMonth : null;
      const date = parseDateText(command.text, today, month);
      if (!date) return [send(chatId, `Sorry, I did not understand that.\n\n${HELP_TEXT}`)];
      if (who.pendingMonth) await setPending(who.linkId, null);
      return [send(chatId, await dayMessage(who.user, date))];
    }
  }
}
