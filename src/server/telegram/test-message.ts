import "server-only";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { botWords } from "@/lib/bot-words";
import { testKeyboard } from "@/lib/telegram-format";
import type { TgLang } from "@/lib/tg-lang";
import { chatGone, telegramCall, TelegramError } from "./api";

// The Telegram test: a message with one button, "I got it". The tap is the proof that this chat
// really gets messages from the app (the number is right, the bot is not blocked, the person reads
// it). Sent from Settings → Telegram by the person, or by the office from a staff page. Both the
// sending and the tap are in the audit log, which is also where the page reads the state from:
// no new table. Only taps after the current link count, so a new chat must be tested again.

/** Whose chat: an account (Settings → Telegram) or a staff row (its own chat, or its login's). */
export type TestOwner = { userId: string; driverId?: string | null } | { userId?: string | null; driverId: string };

export const TEST_SENT = "telegram.test";
export const TEST_OK = "telegram.test_ok";
/** Seconds between two test messages to the same person. */
export const TEST_GAP_S = 60;

const entities = (o: TestOwner) => [...(o.userId ? [{ entityType: "user", entityId: o.userId }] : []), ...(o.driverId ? [{ entityType: "driver", entityId: o.driverId }] : [])];

export type TestState = { kind: "none" } | { kind: "waiting"; sentAt: Date } | { kind: "ok"; at: Date };

/** The newest test since the chat was linked: received, sent and waiting for the tap, or none. */
export async function testState(owner: TestOwner, linkedAt: Date): Promise<TestState> {
  const rows = await prisma.auditLog.findMany({
    where: { OR: entities(owner), action: { in: [TEST_SENT, TEST_OK] }, createdAt: { gte: linkedAt } },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: { action: true, createdAt: true },
  });
  const ok = rows.find((r) => r.action === TEST_OK);
  if (ok) return { kind: "ok", at: ok.createdAt };
  const sent = rows.find((r) => r.action === TEST_SENT);
  return sent ? { kind: "waiting", sentAt: sent.createdAt } : { kind: "none" };
}

export type SendResult = "sent" | "too-soon" | "gone" | "bad-token" | "unreachable";

/**
 * Sends the test to this chat, at most once a minute for the person (claimed in reminder_log, so
 * parallel taps send one). A chat that no longer takes messages is reported as "gone"; the caller
 * removes that link.
 */
export async function sendTestMessage(input: { owner: TestOwner; actorId: string; chatId: string; name: string; lang: TgLang; token: string; summary: string }): Promise<SendResult> {
  const key = input.owner.driverId ? `driver:${input.owner.driverId}` : `user:${input.owner.userId}`;
  const recent = await prisma.auditLog.findFirst({ where: { OR: entities(input.owner), action: TEST_SENT, createdAt: { gt: new Date(Date.now() - TEST_GAP_S * 1000) } }, select: { id: true } });
  const claimed = recent ? { count: 0 } : await prisma.reminderLog.createMany({ data: [{ key: `tgtest:${key}:${Math.floor(Date.now() / 60_000)}` }], skipDuplicates: true });
  if (claimed.count === 0) return "too-soon";
  const [first] = entities(input.owner);
  await audit(prisma, { actorId: input.actorId, action: TEST_SENT, entityType: first.entityType, entityId: first.entityId, summary: input.summary });
  const w = botWords(input.lang);
  try {
    await telegramCall("sendMessage", { chat_id: input.chatId, text: w.test(input.name), reply_markup: testKeyboard(w.gotIt) }, { token: input.token });
    return "sent";
  } catch (err) {
    if (chatGone(err)) return "gone";
    console.error("Telegram test message failed:", err instanceof Error ? err.message : err);
    return err instanceof TelegramError && err.code === 401 ? "bad-token" : "unreachable";
  }
}

/** "I got it": recorded once for each test (a second tap only says thank you). */
export async function recordTestOk(owner: TestOwner, actorId: string | null, name: string): Promise<void> {
  const [first] = entities(owner);
  await prisma.$transaction(async (tx) => {
    // One at a time for this person, so two quick taps write one line.
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`tgtest:${first.entityType}:${first.entityId}`}, 0))`;
    const last = await tx.auditLog.findFirst({ where: { OR: entities(owner), action: { in: [TEST_SENT, TEST_OK] } }, orderBy: { createdAt: "desc" }, select: { action: true } });
    if (last?.action === TEST_OK) return;
    await audit(tx, { actorId, action: TEST_OK, entityType: first.entityType, entityId: first.entityId, summary: `${name}: the Telegram test message arrived` });
  });
}
