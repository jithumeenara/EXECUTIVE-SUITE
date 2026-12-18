import "server-only";
import { createHash } from "node:crypto";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { DEFAULT_REMINDERS, istMinuteOfDay, parseClock } from "@/lib/reminders";
import { SETTLE_MIN, TRIP_LATE_MIN, daySheet, firstSheetDue, nextMark, overDue, overKeyboard, overText, sheetEnds, sheetKey, sheetText, stillToCome, tripDue, tripKeyboard, tripMovedText, tripOffText, tripText, type TripKeyboard } from "@/lib/staff-message";
import { dayAllowed } from "@/lib/staff-access";
import { addDaysKey, istDateKey } from "@/lib/time";
import { claim, retryable, unreachable } from "@/server/reminders";
import { getReminderSettings } from "@/server/system-settings";
import { chatGone, telegramCall } from "@/server/telegram/api";
import { dropTelegramLink } from "@/server/telegram/links";
import { TRIP, drives, loadDay, loginMarks, overCard, programmesOn, staffChats, staffThere, tripCard, type StaffChat } from "@/server/telegram/staff-chats";

// Messages to staff on Telegram, run by the worker every minute:
//   - the day sheet, to the people who go along on that day only (day_people) and the drivers of its
//     trips: the evening before, and once more when it changed (after SETTLE_MIN minutes of quiet);
//   - a trip's message with its "Departed" / "Arrived" button, before it leaves;
//   - "Is it over?" when a programme is about to end, to the staff who are with the executive then.
// What was sent is kept in reminder_log, claimed before sending:
//   sheet:<day>:<staff>:<number>:<hash>:<ends>   the sheets sent for a day; the last one is compared
//   sheet-seen:<day>:<staff>:<hash>              since when the day has looked like this
//   trip:<journey>:<chat link>:<leaves at>       one message for each departure time; removed when
//                                                the driver is told that the trip is off
//   ask-over:<programme>:<chat link>:<end>       one question for each expected end
// They only tell people; nothing here changes a programme or a trip.

export type StaffMessage =
  | { kind: "sheet"; key: string; who: StaffChat; date: string; text: string; waits: false }
  /** A change that has not settled yet: noted now, sent some minutes later if it is still so. */
  | { kind: "sheet"; key: string; who: StaffChat; date: string; text: string; waits: true }
  | { kind: "trip"; key: string; who: StaffChat; text: string; keyboard: TripKeyboard; waits: false }
  | { kind: "over"; key: string; who: StaffChat; text: string; keyboard: TripKeyboard; waits: false }
  /** About a trip already sent: it is off, or leaves at another time. Claimed by removing the trip's key. */
  | { kind: "trip-off"; key: string; sentAt: Date; who: StaffChat; text: string; waits: false };

const hash = (text: string) => createHash("sha256").update(text).digest("hex").slice(0, 16);

async function planSheets(chats: StaffChat[], now: Date, times: { morning: number | null; evening: number | null }): Promise<{ messages: StaffMessage[]; stale: string[] }> {
  // Morning messages switched off, evening ones on: people added during the day still get theirs.
  const first = { evening: times.evening, morning: times.morning ?? (times.evening === null ? null : parseClock(DEFAULT_REMINDERS.morning)) };
  const today = istDateKey(now);
  const out: StaffMessage[] = [];
  const stale: string[] = [];
  for (const date of [today, addDaysKey(today, 1)]) {
    const logged = await prisma.reminderLog.findMany({ where: { OR: [{ key: { startsWith: `sheet:${date}:` } }, { key: { startsWith: `sheet-seen:${date}:` } }] } });
    const due = firstSheetDue(date, today, istMinuteOfDay(now), first);
    const sent = new Map<string, { n: number; hash: string; ends: number; at: Date }>();
    for (const l of logged) {
      const m = /^sheet:[\d-]+:([0-9a-f-]+):(\d+):([0-9a-f]+):(\d+)$/.exec(l.key);
      if (m && Number(m[2]) > (sent.get(m[1])?.n ?? 0)) sent.set(m[1], { n: Number(m[2]), hash: m[3], ends: Number(m[4]), at: l.sentAt });
    }
    // A day their login does not open (yet) is not an empty day: nothing is said about it.
    const people = chats.filter((c) => (due || sent.has(c.driverId)) && (!c.staff || dayAllowed(c.staff, today, date)));
    if (people.length === 0) continue;
    const day = await loadDay(date, people.map((p) => p.driverId));
    for (const who of people) {
      const last = sent.get(who.driverId);
      // A sheet sent to an older chat does not count: the person has it no more.
      const has = last !== undefined && last.at >= who.linkedAt;
      const sections = daySheet(who, date, today, day);
      if (!has && (!due || !stillToCome(sections, now))) continue;
      const print = hash(sheetKey(sections));
      const seenKey = `sheet-seen:${date}:${who.driverId}:`;
      // Another version in between starts the quiet minutes again.
      stale.push(...logged.map((l) => l.key).filter((k) => k.startsWith(seenKey) && k !== seenKey + print));
      if (has && last.hash === print) continue;
      // Both the old and the new sheet are over: a correction of the past, not news.
      const ends = sheetEnds(sections);
      const minute = now.getTime() / 60_000;
      if (has && ends <= minute && last.ends <= minute) continue;
      const seen = logged.find((l) => l.key === seenKey + print);
      const settled = seen !== undefined && now.getTime() - seen.sentAt.getTime() >= SETTLE_MIN * 60_000;
      const text = sheetText(date, today, sections, has, who.lang);
      if (settled) out.push({ kind: "sheet", waits: false, who, date, text, key: `sheet:${date}:${who.driverId}:${(last?.n ?? 0) + 1}:${print}:${ends}` });
      else out.push({ kind: "sheet", waits: true, who, date, text, key: seenKey + print });
    }
  }
  return { messages: out, stale };
}

const tripKey = (journeyId: string, who: StaffChat, leaves: Date) => `trip:${journeyId}:${who.linkId}:${leaves.toISOString()}`;

/** Trips a driver was told about that are off now, belong to somebody else, or leave at another time. */
async function planTripsOff(chats: StaffChat[], now: Date, lead: number | null): Promise<StaffMessage[]> {
  const logged = await prisma.reminderLog.findMany({ where: { key: { startsWith: "trip:" }, sentAt: { gt: new Date(now.getTime() - 12 * 3600_000), lte: now } } });
  const told = logged.flatMap((l) => {
    const m = /^trip:([0-9a-f-]+):([0-9a-f-]+):(.+)$/.exec(l.key);
    const who = m && chats.find((c) => c.linkId === m[2]);
    const leaves = new Date(m?.[3] ?? "");
    return m && who && leaves.getTime() > now.getTime() - TRIP_LATE_MIN * 60_000 ? [{ ...l, who, leaves, journeyId: m[1] }] : [];
  });
  if (told.length === 0) return [];
  const journeys = new Map((await prisma.journey.findMany({ where: { id: { in: told.map((t) => t.journeyId) } }, select: TRIP })).map((j) => [j.id, j]));
  return told.flatMap(({ key, sentAt, who, leaves, journeyId }): StaffMessage[] => {
    const j = journeys.get(journeyId);
    const off = { kind: "trip-off", key, sentAt, who, waits: false } as const;
    const leg = j?.segments.find((s) => s.driverId === who.driverId);
    const first = j?.segments[0];
    // On its way: over for the driver of the first leg, still to come for the driver of a later one.
    if (j?.actualArrival || (j?.actualDeparture && (leg ? leg === first : leaves.getTime() === first?.departAt.getTime()))) return [];
    if (!j || !leg || j.status === "CANCELLED") return [{ ...off, text: tripOffText(leaves, who.lang) }];
    // A new time that is near has its own message with the button.
    if (leg.departAt.getTime() === leaves.getTime() || tripDue(leg.departAt, now, lead) || logged.some((l) => l.key === tripKey(journeyId, who, leg.departAt))) return [];
    return [{ ...off, text: tripMovedText(leaves, leg.departAt, who.lang) }];
  });
}

async function planTrips(chats: StaffChat[], now: Date, lead: number | null): Promise<StaffMessage[]> {
  if (lead === null || chats.length === 0) return [];
  const journeys = await prisma.journey.findMany({
    where: {
      status: { in: ["PLANNED", "IN_PROGRESS"] },
      executive: { active: true },
      segments: { some: { driverId: { in: chats.map((c) => c.driverId) }, departAt: { gt: new Date(now.getTime() - TRIP_LATE_MIN * 60_000), lte: new Date(now.getTime() + lead * 60_000) } } },
    },
    select: TRIP,
  });
  return journeys.flatMap((j) =>
    chats.flatMap((who): StaffMessage[] => {
      const leg = j.segments.find((s) => s.driverId === who.driverId);
      if (!leg || !tripDue(leg.departAt, now, lead) || !drives(who, j, now)) return [];
      const card = tripCard(who, j);
      // Already marked as far as this person can: nothing left to tell.
      if (j.actualDeparture && leg === j.segments[0] && nextMark(card) === null) return [];
      return [{ kind: "trip", waits: false, who, text: tripText(card, who.lang), keyboard: tripKeyboard(card, who.lang), key: tripKey(j.id, who, leg.departAt) }];
    }),
  );
}

async function planQuestions(chats: StaffChat[], now: Date): Promise<StaffMessage[]> {
  const out: StaffMessage[] = [];
  for (const p of await programmesOn(now)) {
    const card = overCard(p, false);
    if (!overDue(card, now)) continue;
    const there = await staffThere(p);
    for (const who of chats) {
      // A PA is asked about a programme that is going on by the office's own question (reminders.ts).
      if (who.office === "pa" && p.status === "ONGOING") continue;
      if (there.has(who.driverId) && loginMarks(who, p, now)) out.push({ kind: "over", waits: false, who, text: overText(card, who.lang), keyboard: overKeyboard(card, who.lang), key: `ask-over:${p.id}:${who.linkId}:${card.end.toISOString()}` });
    }
  }
  return out;
}

/** Everything due at `now`. Trips already sent are still listed (the key decides). */
async function planStaffMessages(now: Date): Promise<{ messages: StaffMessage[]; stale: string[] }> {
  const chats = await staffChats();
  if (chats.length === 0) return { messages: [], stale: [] };
  const { departureLead: lead, ...times } = await getReminderSettings();
  // Trips first: they are the most urgent.
  const trips = [...(await planTripsOff(chats, now, lead)), ...(await planTrips(chats, now, lead)), ...(await planQuestions(chats, now))];
  const sheets = await planSheets(chats, now, times);
  return { messages: [...trips, ...sheets.messages], stale: sheets.stale };
}

/** True when this run may send it: the key was new, or (trip off) still there. */
const take = async (m: StaffMessage, now: Date) => (m.kind === "trip-off" ? (await prisma.reminderLog.deleteMany({ where: { key: m.key } })).count === 1 : claim(m.key, now));
const giveBack = (m: StaffMessage) => (m.kind === "trip-off" ? claim(m.key, m.sentAt) : prisma.reminderLog.deleteMany({ where: { key: m.key } }));

/** Sends what is due. Returns how many of each kind went out. */
export async function runStaffMessages(token: string | null, now = new Date()): Promise<{ sheets: number; trips: number; questions: number; failed: number }> {
  const done = { sheets: 0, trips: 0, questions: 0, failed: 0 };
  if (!token) return done;
  const { messages, stale } = await planStaffMessages(now);
  if (stale.length > 0) await prisma.reminderLog.deleteMany({ where: { key: { in: stale } } });
  for (const m of messages) {
    if (!(await take(m, now)) || m.waits) continue;
    try {
      await telegramCall("sendMessage", { chat_id: m.who.chatId, text: m.text, ...("keyboard" in m && m.keyboard.inline_keyboard.length > 0 ? { reply_markup: m.keyboard } : {}), link_preview_options: { is_disabled: true } }, { token });
      done[m.kind === "sheet" ? "sheets" : m.kind === "over" ? "questions" : "trips"]++;
      // Only the newest time counts as told: put back to an earlier one, the trip is sent again.
      if (m.kind === "trip") await prisma.reminderLog.deleteMany({ where: { key: { startsWith: m.key.slice(0, m.key.indexOf(m.who.linkId) + m.who.linkId.length + 1), not: m.key } } });
    } catch (err) {
      done.failed++;
      console.error(`Staff message ${m.kind} failed:`, err instanceof Error ? err.message : err);
      if (chatGone(err) && m.who.office) await dropTelegramLink(m.who.userId!, "the chat no longer accepts messages", null, prisma, false).catch(() => undefined);
      else if (chatGone(err)) {
        // The person blocked the bot or the chat is gone: stop sending there.
        await prisma
          .$transaction(async (tx) => {
            const gone = await tx.driverTelegramLink.deleteMany({ where: { id: m.who.linkId } });
            if (gone.count > 0) await audit(tx, { actorId: null, action: "driver.telegram", entityType: "driver", entityId: m.who.driverId, summary: `Telegram link of ${m.who.name} ended: the chat no longer accepts messages` });
          })
          .catch(() => undefined);
      } else if (retryable(err)) await giveBack(m).catch(() => undefined);
      if (unreachable(err)) break;
    }
  }
  return done;
}

/** For the check script: what is due at `now`, and whether it was already sent. */
export async function previewStaffMessages(now: Date) {
  const { messages: planned } = await planStaffMessages(now);
  const logged = new Set((await prisma.reminderLog.findMany({ where: { key: { in: planned.map((p) => p.key) } }, select: { key: true } })).map((r) => r.key));
  return planned.map((p) => ({ kind: p.kind, name: p.who.name, text: p.text, waits: p.waits, alreadySent: !p.waits && p.kind !== "trip-off" && logged.has(p.key) }));
}
