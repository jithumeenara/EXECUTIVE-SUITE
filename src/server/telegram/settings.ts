import "server-only";
import { alertWords } from "@/i18n/alert-messages";
import { fmt } from "@/i18n/format";
import { calledAs } from "@/lib/alert-text";
import { prisma } from "@/lib/db";
import { esc } from "@/lib/tg-html";
import { readerOf } from "@/server/alerts";
import { refusedChat } from "@/server/alert-send";
import { getSetting } from "@/server/system-settings";
import { botToken, chatGone, telegramCall } from "./api";

export const BOT_NAME = "telegram.botName";
/** The bot's name, once its token is saved; null: Telegram is not set up. */
export const botName = async () => ((await botToken().catch(() => null)) ? getSetting(BOT_NAME) : null);

/** A test message with "I got it"; one a minute, claimed first so a double tap sends one. */
export async function sendTest(userId: string): Promise<"sent" | "wait" | "noLink" | "refused" | "failed"> {
  const link = await prisma.telegramLink.findUnique({ where: { userId }, include: { user: { select: { name: true, locale: true, alertLabel: true } } } });
  const token = await botToken();
  if (!link || !token) return "noLink";
  const now = new Date();
  const { count } = await prisma.telegramLink.updateMany({ where: { id: link.id, OR: [{ testSentAt: null }, { testSentAt: { lt: new Date(now.getTime() - 60_000) } }] }, data: { testSentAt: now, testOkAt: null } });
  if (!count) return "wait";
  const reader = await readerOf({ user: link.user, person: null });
  const w = alertWords(reader.locale);
  try {
    await telegramCall("sendMessage", { chat_id: link.chatId, text: fmt(w.bot.test, { to: esc(calledAs(reader)) }), reply_markup: { inline_keyboard: [[{ text: w.buttons.test, callback_data: "t:ok" }]] } }, { token });
    await prisma.telegramLink.updateMany({ where: { id: link.id }, data: { refusedAt: null } });
    return "sent";
  } catch (err) {
    if (!chatGone(err)) return "failed";
    await refusedChat(link.chatId);
    return "refused";
  }
}

export interface Unreached {
  key: string;
  name: string;
  why: "noLink" | "refused";
  login: boolean;
}

/** Who gets no message although alerts are meant for them: for the Global Admin. */
export async function unreached(): Promise<Unreached[]> {
  const [logins, people] = await Promise.all([
    prisma.user.findMany({ where: { active: true, alertLabel: { in: ["executive", "pa"] }, OR: [{ telegramLink: null }, { telegramLink: { refusedAt: { not: null } } }] }, select: { id: true, name: true, telegramLink: { select: { id: true } } }, orderBy: { name: "asc" } }),
    prisma.person.findMany({ where: { active: true, userId: null, OR: [{ role: "driver", telegramLink: null }, { telegramLink: { refusedAt: { not: null } } }] }, select: { id: true, name: true, telegramLink: { select: { id: true } } }, orderBy: { name: "asc" } }),
  ]);
  const row = (login: boolean) => (x: { id: string; name: string; telegramLink: unknown }): Unreached => ({ key: x.id, name: x.name, why: x.telegramLink ? "refused" : "noLink", login });
  return [...logins.map(row(true)), ...people.map(row(false))];
}
