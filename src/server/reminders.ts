import "server-only";
import { prisma } from "@/lib/db";
import { effectiveEnd, leaveBy } from "@/lib/conflicts";
import { summariseDay } from "@/lib/day-summary";
import type { Role } from "@/lib/permissions";
import { dailyDue, departureDue, formatClock, questionDue, reminderKey } from "@/lib/reminders";
import { finishQuestion, startQuestion, type InlineKeyboard } from "@/lib/telegram-format";
import { addDaysKey, formatDuration, formatLongDay, formatTime, istDateKey } from "@/lib/time";
import { getDayPlan } from "@/server/day-plan";
import { getReminderSettings, getTwoFactorPolicy } from "@/server/system-settings";
import { executiveIdsFor } from "@/server/visibility";
import { dayMessage } from "@/server/telegram/bot";
import { telegramCall } from "@/server/telegram/api";
import { telegramRole } from "@/server/telegram/links";

// Timed reminders, run by the worker every minute (scripts/worker.ts):
//   - morning schedule (Telegram), end-of-day summary (Telegram),
//   - "leave by" reminder before a departure (bell notification, forwarded to Telegram by the outbox),
//   - "has it started? / has it finished?" questions with buttons to the executive's PAs (Telegram).
// Each reminder has a unique key in reminder_log, written before sending, so it goes out at most once.
// Reminders never change a programme; the buttons use the same rules as the web (programme-status.ts).

export type PlannedReminder =
  | { key: string; kind: "morning" | "evening"; userId: string; userName: string; chatId: string; text: string }
  | { key: string; kind: "start" | "finish"; userId: string; userName: string; chatId: string; text: string; keyboard: InlineKeyboard }
  | { key: string; kind: "departure"; userIds: string[]; title: string; body: string; href: string };

const OFFICE: readonly Role[] = ["superadmin", "admin", "pa"];

interface LinkedPerson {
  userId: string;
  name: string;
  role: Role;
  chatId: string;
}

/** Linked chats whose account may use the bot now (same rules as the bot itself). */
async function usableLinks(): Promise<LinkedPerson[]> {
  const [links, policy] = await Promise.all([
    prisma.telegramLink.findMany({ include: { user: { select: { id: true, name: true, role: true, banned: true, twoFactorEnabled: true } } } }),
    getTwoFactorPolicy(),
  ]);
  return links.flatMap((l) => {
    const role = telegramRole(l.user, policy);
    return role ? [{ userId: l.user.id, name: l.user.name, role, chatId: l.chatId }] : [];
  });
}

async function eveningMessage(user: { id: string; role: Role }, date: string, now: Date): Promise<string> {
  const ids = await executiveIdsFor(user);
  const executives = await prisma.executive.findMany({ where: { active: true, ...(ids === null ? {} : { id: { in: ids } }) }, orderBy: { name: "asc" }, select: { id: true, name: true, defaultBufferMinutes: true } });
  const out = [`🌙 End of day · ${formatLongDay(new Date(`${date}T12:00:00+05:30`))}`];
  if (executives.length === 0) return `${out[0]}\n\nNo executive is assigned to you yet.`;
  for (const e of executives) {
    const plan = await getDayPlan(e, date);
    const events = await prisma.programmeStatusEvent.findMany({ where: { programmeId: { in: plan.programmes.map((p) => p.id) } }, select: { programmeId: true, toStatus: true, createdAt: true } });
    const s = summariseDay(plan.programmes.map((p) => ({ ...p, events: events.filter((x) => x.programmeId === p.id) })), now);
    const tomorrow = (await getDayPlan(e, addDaysKey(date, 1))).analysis.programmes[0];
    out.push(
      "",
      e.name,
      plan.programmes.length === 0
        ? "No programmes today."
        : `Completed ${s.totals.completed} · Not marked ${s.totals.missed} · Cancelled/postponed ${s.totals.cancelledOrPostponed}${s.totals.extended ? ` · Ran over ${s.totals.extended} (+${formatDuration(s.totals.extendedMinutes)})` : ""}`,
      ...s.rows.filter((r) => r.outcome === "missed").map((r) => `   Not marked: “${r.title}” (${formatTime(r.officialStart)})`),
      tomorrow ? `Tomorrow first: ${formatTime(tomorrow.start)} ${tomorrow.title}${tomorrow.venueName ? ` · ${tomorrow.venueName}` : ""}` : "Tomorrow: nothing scheduled.",
    );
  }
  return out.join("\n").slice(0, 4000);
}

/** Everything due at `now` (not yet checked against the log). */
export async function planReminders(now = new Date()): Promise<PlannedReminder[]> {
  const settings = await getReminderSettings();
  const today = istDateKey(now);
  const links = await usableLinks();
  const planned: PlannedReminder[] = [];

  if (dailyDue(now, settings.morning)) {
    for (const l of links) planned.push({ key: reminderKey.morning(l.userId, today), kind: "morning", userId: l.userId, userName: l.name, chatId: l.chatId, text: `☀️ Good morning. ${await dayMessage({ id: l.userId, role: l.role }, today)}` });
  }
  if (dailyDue(now, settings.evening)) {
    for (const l of links.filter((x) => OFFICE.includes(x.role) || x.role === "executive")) {
      planned.push({ key: reminderKey.evening(l.userId, today), kind: "evening", userId: l.userId, userName: l.name, chatId: l.chatId, text: await eveningMessage({ id: l.userId, role: l.role }, today, now) });
    }
  }

  const executives = await prisma.executive.findMany({ where: { active: true }, select: { id: true, name: true, userId: true, defaultBufferMinutes: true, pas: { select: { userId: true } } } });
  for (const e of executives) {
    const plan = await getDayPlan(e, today);
    const pas = e.pas.map((a) => a.userId);
    const linkedPas = links.filter((l) => pas.includes(l.userId));
    for (const p of plan.analysis.programmes) {
      // Leave-by reminder: from a planned journey, else from the travel estimate between programmes.
      if (p.status === "PLANNED" || p.status === "CONFIRMED") {
        const journey = plan.journeys.find((j) => j.toProgrammeId === p.id && j.segments.length > 0);
        const gap = plan.analysis.gaps.find((g) => g.toId === p.id);
        const plannedDeparture = journey?.segments[0]?.departAt ?? null;
        const departAt = leaveBy(plannedDeparture, gap);
        if (departAt && departureDue(departAt, now, settings.departureLead)) {
          const to = [...new Set([...(e.userId ? [e.userId] : []), ...pas])];
          if (to.length > 0) {
            planned.push({
              key: reminderKey.departure(p.id, departAt),
              kind: "departure",
              userIds: to,
              title: `Leave by ${formatTime(departAt)} for “${p.title}”`,
              body: `${e.name}: “${p.title}” starts at ${formatTime(p.start)}${p.venueName ? ` at ${p.venueName}` : ""}.${plannedDeparture && plannedDeparture.getTime() !== departAt.getTime() ? ` Planned departure ${formatTime(plannedDeparture)}; leaving by ${formatTime(departAt)} keeps the buffer.` : ""}${gap?.status === "conflict" ? " The plan does not leave enough time: check the travel." : ""}`,
              href: `/programmes/${p.id}`,
            });
          }
        }
      }
      // Questions with buttons, to the executive's linked PAs. The first answer wins.
      const end = effectiveEnd(p);
      if ((p.status === "PLANNED" || p.status === "CONFIRMED" || p.status === "EN_ROUTE") && questionDue(p.start, now)) {
        const q = startQuestion({ programmeId: p.id, title: p.title, executive: e.name, start: formatTime(p.start), venue: p.venueName ?? null, ended: end <= now });
        for (const l of linkedPas) planned.push({ key: reminderKey.start(p.id, l.userId, p.start), kind: "start", userId: l.userId, userName: l.name, chatId: l.chatId, text: q.text, keyboard: q.keyboard });
      } else if (p.status === "ONGOING" && questionDue(end, now)) {
        const q = finishQuestion({ programmeId: p.id, title: p.title, executive: e.name, end: formatTime(end) });
        for (const l of linkedPas) planned.push({ key: reminderKey.finish(p.id, l.userId, end), kind: "finish", userId: l.userId, userName: l.name, chatId: l.chatId, text: q.text, keyboard: q.keyboard });
      }
    }
  }
  return planned;
}

/** Claims a key in the log. False when this reminder was already sent. */
async function claim(key: string): Promise<boolean> {
  const res = await prisma.reminderLog.createMany({ data: [{ key }], skipDuplicates: true });
  return res.count === 1;
}

/** Sends what is due. With no bot token, only the bell reminders go out. Returns what was sent. */
export async function runReminders(token: string | null, now = new Date()): Promise<{ sent: PlannedReminder[]; failed: number }> {
  const planned = await planReminders(now);
  const sent: PlannedReminder[] = [];
  let failed = 0;
  for (const r of planned) {
    if (r.kind !== "departure" && !token) continue;
    if (!(await claim(r.key))) continue;
    try {
      if (r.kind === "departure") {
        await prisma.notification.createMany({ data: r.userIds.map((userId) => ({ userId, kind: "reminder.departure", severity: "warning", title: r.title, body: r.body, href: r.href })) });
      } else {
        await telegramCall("sendMessage", { chat_id: r.chatId, text: r.text, ...("keyboard" in r ? { reply_markup: r.keyboard } : {}), link_preview_options: { is_disabled: true } }, { token: token! });
      }
      sent.push(r);
    } catch (err) {
      failed++;
      console.error(`Reminder ${r.kind} failed:`, err instanceof Error ? err.message : err);
    }
  }
  // Keep the log small: keys older than 30 days can no longer be due.
  if (Math.random() < 0.02) await prisma.reminderLog.deleteMany({ where: { sentAt: { lt: new Date(now.getTime() - 30 * 86_400_000) } } });
  return { sent, failed };
}

/** For the check script: what is due at `now`, and whether each was already sent. */
export async function previewReminders(now: Date) {
  const planned = await planReminders(now);
  const logged = new Set((await prisma.reminderLog.findMany({ where: { key: { in: planned.map((p) => p.key) } }, select: { key: true } })).map((r) => r.key));
  const settings = await getReminderSettings();
  return {
    settings: {
      morning: settings.morning === null ? "off" : formatClock(settings.morning),
      evening: settings.evening === null ? "off" : formatClock(settings.evening),
      departureLead: settings.departureLead ?? "off",
    },
    due: planned.map((p) => ({ ...p, alreadySent: logged.has(p.key) })),
  };
}
