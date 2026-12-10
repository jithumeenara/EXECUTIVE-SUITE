import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { effectiveEnd } from "@/lib/conflicts";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { ROLES, type Role } from "@/lib/permissions";
import { isTwoFactorRequired } from "@/lib/two-factor-policy";
import { formatLongDay, formatTime, parseISTDateTime, todayKey } from "@/lib/time";
import { HELP_TEXT, addDays, dayKeyboard, formatDay, monthKeyboard, monthLabel, parseCallback, parseCommand, parseDateText, type DayLine, type InlineKeyboard } from "@/lib/telegram-format";
import { getDayPlan } from "@/server/day-plan";
import { getTwoFactorPolicy } from "@/server/system-settings";
import { executiveIdsFor } from "@/server/visibility";
import type { BotAction } from "./api";

// Telegram bot logic (one update in, a list of replies out). Used by the long-polling worker
// (scripts/worker.ts) and by the webhook (/api/telegram/webhook). Every update is untrusted:
// the chat must be a private chat linked to an active account, and permissions are checked
// again on every request, exactly as in the web app.

export const LINK_CODE_MINUTES = 10;
/** How long a chosen month waits for a typed date. */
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
  message: z.object({ message_id: z.number().int(), chat: Chat, from: From.optional(), text: z.string().max(4096).optional() }).optional(),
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

const NOT_LINKED = "This chat is not linked to Executive Suite. Open the app → Settings → Telegram and tap “Link Telegram”.";

type Linked = { linkId: string; pendingMonth: string | null; user: { id: string; name: string; role: Role } };

/** The linked, active account for this chat and Telegram user; or a reason to refuse. */
async function linkedUser(chatId: string, telegramUserId: string): Promise<Linked | { refuse: string }> {
  const link = await prisma.telegramLink.findUnique({
    where: { chatId },
    include: { user: { select: { id: true, name: true, role: true, banned: true, twoFactorEnabled: true } } },
  });
  if (!link || link.telegramUserId !== telegramUserId) return { refuse: NOT_LINKED };
  const role = (ROLES as readonly string[]).includes(link.user.role ?? "") ? (link.user.role as Role) : null;
  if (link.user.banned || !role) return { refuse: "This account cannot use the bot. Ask your administrator." };
  if (!link.user.twoFactorEnabled && isTwoFactorRequired(await getTwoFactorPolicy(), role)) {
    return { refuse: "Turn on two-step verification in the app first (Settings → Two-step verification)." };
  }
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
        leaveBy: gap?.latestDeparture && gap.travelMinutes ? formatTime(gap.latestDeparture) : null,
        clash: gap?.status === "conflict",
      };
    });
    sections.push({ executive: user.role === "executive" && executives.length === 1 ? null : e.name, lines });
  }
  return formatDay(label, sections);
}

const send = (chatId: string, text: string, reply_markup?: InlineKeyboard): BotAction => ({ method: "sendMessage", params: { chat_id: chatId, text, reply_markup, link_preview_options: { is_disabled: true } } });
const edit = (chatId: string, messageId: number, text: string, reply_markup?: InlineKeyboard): BotAction => ({ method: "editMessageText", params: { chat_id: chatId, message_id: messageId, text, reply_markup } });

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
    const who = await linkedUser(chatId, String(cb.from.id));
    if ("refuse" in who) return [send(chatId, who.refuse), answer];
    const choice = parseCallback(cb.data);
    const messageId = cb.message.message_id;
    if (!choice) return [{ method: "answerCallbackQuery", params: { callback_query_id: cb.id, text: "That button is no longer valid. Type schedule." } }];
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

  if (!message?.text || message.chat.type !== "private" || !message.from || message.from.is_bot) return [];
  const chatId = String(message.chat.id);
  const telegramUserId = String(message.from.id);
  if (rateLimited(chatId)) return [];
  const command = parseCommand(message.text);

  if (command.kind === "start") {
    if (!command.code) {
      const who = await linkedUser(chatId, telegramUserId);
      return [send(chatId, "refuse" in who ? NOT_LINKED : HELP_TEXT)];
    }
    const row = await prisma.telegramLinkCode.findUnique({ where: { codeHash: hashLinkCode(command.code) }, include: { user: { select: { id: true, name: true, banned: true } } } });
    if (!row || row.usedAt || row.expiresAt < new Date() || row.user.banned) {
      return [send(chatId, "This link has expired or was already used. Open the app → Settings → Telegram and tap “Link Telegram” again.")];
    }
    const username = message.from.username ?? null;
    const claimed = await prisma.$transaction(async (tx) => {
      const used = await tx.telegramLinkCode.updateMany({ where: { codeHash: row.codeHash, usedAt: null }, data: { usedAt: new Date() } });
      if (used.count === 0) return false;
      // One chat per person and one person per chat: a new link replaces older ones.
      await tx.telegramLink.deleteMany({ where: { OR: [{ userId: row.userId }, { chatId }] } });
      await tx.telegramLink.create({ data: { userId: row.userId, chatId, telegramUserId, username } });
      await audit(tx, { actorId: row.userId, action: "telegram.link", entityType: "user", entityId: row.userId, summary: `Linked Telegram${username ? ` (@${username})` : ""}` });
      return true;
    });
    if (!claimed) return [send(chatId, "This link was already used. Create a new one in the app.")];
    return [send(chatId, `Linked to Executive Suite as ${row.user.name}.\n\n${HELP_TEXT}`)];
  }

  const who = await linkedUser(chatId, telegramUserId);
  if ("refuse" in who) return [send(chatId, who.refuse)];
  const today = todayKey();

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
    default: {
      const date = parseDateText(command.text, today, who.pendingMonth);
      if (!date) return [send(chatId, `Sorry, I did not understand that.\n\n${HELP_TEXT}`)];
      if (who.pendingMonth) await setPending(who.linkId, null);
      return [send(chatId, await dayMessage(who.user, date))];
    }
  }
}
