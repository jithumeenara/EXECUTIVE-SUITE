import "server-only";
import { prisma } from "@/lib/db";
import { effectiveEnd } from "@/lib/conflicts";
import { summariseDay } from "@/lib/day-summary";
import type { Role } from "@/lib/permissions";
import { dailyDue, departureDue, formatClock, istMinuteOfDay, questionDue, reminderKey } from "@/lib/reminders";
import { finishQuestion, startQuestion, type InlineKeyboard } from "@/lib/telegram-format";
import { addDaysKey, formatDuration, formatLongDay, formatTime, istDateKey } from "@/lib/time";
import { getDayConfirmation } from "@/server/day-confirmation";
import { getDayPlan } from "@/server/day-plan";
import { getReminderSettings, getTwoFactorPolicy } from "@/server/system-settings";
import { executiveIdsFor } from "@/server/visibility";
import { dayMessage } from "@/server/telegram/bot";
import { TelegramError, chatGone, telegramCall } from "@/server/telegram/api";
import { dropTelegramLink, telegramRole } from "@/server/telegram/links";

// Timed reminders, run by the worker every minute (scripts/worker.ts):
//   - morning schedule (Telegram), end-of-day summary (Telegram),
//   - "leave by" reminder before a departure (bell notification, forwarded to Telegram by the outbox),
//   - "has it started? / has it finished?" questions with buttons to the executive's PAs (Telegram).
// Each reminder has a unique key in reminder_log, claimed before sending, so it goes out at most once
// (a send that fails for a passing reason is released and tried again the next minute).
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
    // Drafts were never on the schedule, so they are not "not marked".
    const programmes = plan.programmes.filter((p) => p.status !== "DRAFT");
    const events = await prisma.programmeStatusEvent.findMany({ where: { programmeId: { in: programmes.map((p) => p.id) } }, select: { programmeId: true, toStatus: true, createdAt: true } });
    const s = summariseDay(programmes.map((p) => ({ ...p, events: events.filter((x) => x.programmeId === p.id) })), now);
    const next = addDaysKey(date, 1);
    const nextPlan = await getDayPlan(e, next);
    const tomorrow = nextPlan.analysis.programmes.find((p) => p.status !== "DRAFT");
    // For the office: has tomorrow been looked through?
    const checked = tomorrow && OFFICE.includes(user.role) ? await getDayConfirmation(e.id, next, nextPlan).catch((err) => (console.error("Day confirmation could not be read:", err instanceof Error ? err.message : err), null)) : null;
    out.push(
      "",
      e.name,
      programmes.length === 0
        ? "No programmes today."
        : `Completed ${s.totals.completed} · Not marked ${s.totals.missed} · Cancelled/postponed ${s.totals.cancelledOrPostponed}${s.totals.extended ? ` · Ran over ${s.totals.extended} (+${formatDuration(s.totals.extendedMinutes)})` : ""}`,
      ...s.rows.filter((r) => r.outcome === "in_progress").map((r) => `   Still going: “${r.title}” (from ${formatTime(r.officialStart)})`),
      ...s.rows.filter((r) => r.outcome === "upcoming").map((r) => `   Still to come: “${r.title}” (${formatTime(r.officialStart)})`),
      ...s.rows.filter((r) => r.outcome === "missed").map((r) => `   Not marked: “${r.title}” (${formatTime(r.officialStart)})`),
      tomorrow ? `Tomorrow first: ${formatTime(tomorrow.start)} ${tomorrow.title}${tomorrow.venueName ? ` · ${tomorrow.venueName}` : ""}` : "Tomorrow: nothing scheduled.",
      ...(checked ? [checked.state === "confirmed" ? "Tomorrow is confirmed." : checked.state === "changed" ? "Tomorrow changed after it was confirmed. Please look at it again." : "Tomorrow is not confirmed yet."] : []),
    );
  }
  return out.join("\n").slice(0, 4000);
}

/** The IST days whose programmes can have a reminder due now (around midnight, the next or previous day too). */
function daysToPlan(now: Date): string[] {
  const today = istDateKey(now);
  const t = istMinuteOfDay(now);
  return [...(t < 6 * 60 ? [addDaysKey(today, -1)] : []), today, ...(t >= 20 * 60 ? [addDaysKey(today, 1)] : [])];
}

/** Everything due at `now`. Daily messages already in the log are not built again. */
export async function planReminders(now = new Date()): Promise<PlannedReminder[]> {
  const settings = await getReminderSettings();
  const today = istDateKey(now);
  const links = await usableLinks();
  const planned: PlannedReminder[] = [];

  const morningDue = dailyDue(now, settings.morning);
  const eveningDue = dailyDue(now, settings.evening);
  if (morningDue || eveningDue) {
    const keys = links.flatMap((l) => [reminderKey.morning(l.userId, today), reminderKey.evening(l.userId, today)]);
    const logged = new Set((await prisma.reminderLog.findMany({ where: { key: { in: keys } }, select: { key: true } })).map((r) => r.key));
    for (const l of links) {
      const me = { id: l.userId, role: l.role };
      const morning = reminderKey.morning(l.userId, today);
      if (morningDue && !logged.has(morning)) planned.push({ key: morning, kind: "morning", userId: l.userId, userName: l.name, chatId: l.chatId, text: `☀️ Good morning. ${await dayMessage(me, today)}` });
      const evening = reminderKey.evening(l.userId, today);
      if (eveningDue && !logged.has(evening) && (OFFICE.includes(l.role) || l.role === "executive")) {
        planned.push({ key: evening, kind: "evening", userId: l.userId, userName: l.name, chatId: l.chatId, text: await eveningMessage(me, today, now) });
      }
    }
  }

  const executives = await prisma.executive.findMany({
    where: { active: true },
    select: { id: true, name: true, userId: true, defaultBufferMinutes: true, pas: { select: { userId: true, user: { select: { role: true, banned: true } } } } },
  });
  for (const e of executives) {
    // Only people who are PAs now (an assignment row can outlive a role change).
    const pas = e.pas.filter((a) => a.user.role === "pa" && !a.user.banned).map((a) => a.userId);
    const linkedPas = links.filter((l) => l.role === "pa" && pas.includes(l.userId));
    const seen = new Set<string>();
    for (const day of daysToPlan(now)) {
      const plan = await getDayPlan(e, day);
      for (const p of plan.analysis.programmes) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        // Leave-by reminder: the shared rule between programmes (gap.leaveBy); before the first one, its planned leg.
        if (p.status === "PLANNED" || p.status === "CONFIRMED") {
          const journey = plan.journeys.find((j) => j.toProgrammeId === p.id && j.segments.length > 0);
          const gap = plan.analysis.gaps.find((g) => g.toId === p.id);
          const plannedDeparture = journey?.segments[0]?.departAt ?? null;
          const departAt = gap ? gap.leaveBy : plannedDeparture;
          if (departAt && departureDue(departAt, now, settings.departureLead)) {
            const to = [...new Set([...(e.userId ? [e.userId] : []), ...pas])];
            if (to.length > 0) {
              planned.push({
                // One reminder per programme slot: a changed estimate does not send a second one.
                key: reminderKey.departure(p.id, p.start),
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
          const q = finishQuestion({ programmeId: p.id, title: p.title, executive: e.name, end });
          for (const l of linkedPas) planned.push({ key: reminderKey.finish(p.id, l.userId, end), kind: "finish", userId: l.userId, userName: l.name, chatId: l.chatId, text: q.text, keyboard: q.keyboard });
        }
      }
    }
  }
  return planned;
}

/** Claims a key in the log. False when this reminder was already sent. */
export async function claim(key: string, sentAt = new Date()): Promise<boolean> {
  const res = await prisma.reminderLog.createMany({ data: [{ key, sentAt }], skipDuplicates: true });
  return res.count === 1;
}

/** Telegram could not be reached at all: the rest of this run waits for the next minute. */
export const unreachable = (err: unknown) => err instanceof TelegramError && err.code === 0;
/**
 * A passing failure (network, Telegram busy): worth trying again next minute. After a timeout the
 * message may have arrived all the same and come twice, which is better than not at all.
 */
export const retryable = (err: unknown) => !(err instanceof TelegramError) || unreachable(err) || err.code === 429 || err.code >= 500;

/** Sends what is due. With no bot token, only the bell reminders go out. Returns what was sent. */
export async function runReminders(token: string | null, now = new Date()): Promise<{ sent: PlannedReminder[]; failed: number }> {
  const planned = await planReminders(now);
  const sent: PlannedReminder[] = [];
  let failed = 0;
  let offline = false;
  for (const r of planned) {
    if (r.kind !== "departure" && (!token || offline)) continue;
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
      offline ||= unreachable(err);
      console.error(`Reminder ${r.kind} failed:`, err instanceof Error ? err.message : err);
      if ("chatId" in r && chatGone(err)) {
        // The person blocked the bot or the chat is gone: stop sending there.
        await dropTelegramLink(r.userId, "the chat no longer accepts messages", null, prisma, false).catch(() => undefined);
      } else if (retryable(err)) {
        await prisma.reminderLog.deleteMany({ where: { key: r.key } }).catch(() => undefined);
      }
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
