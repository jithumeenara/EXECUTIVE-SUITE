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
import { chatViewer, whoSees, whoSeesJourney } from "@/server/programme-privacy";
import { privateBefore } from "@/lib/programme-privacy";
import { getReminderSettings, getTwoFactorPolicy } from "@/server/system-settings";
import { executiveIdsFor } from "@/server/visibility";
import { dayMessage } from "@/server/telegram/bot";
import { TelegramError, chatGone, telegramCall } from "@/server/telegram/api";
import { dropTelegramLink, telegramRole } from "@/server/telegram/links";
import { oneLine } from "@/lib/schedule-alerts";
import { b, fitLines } from "@/lib/tg-html";
import { accountLang, tgLongDay, type TgLang } from "@/lib/tg-lang";
import { botWords } from "@/lib/bot-words";
import { fmt } from "@/i18n";
import { notify, type Notice } from "@/server/notices";
import { executiveLabel } from "@/lib/executive-label";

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
  | { key: string; kind: "departure"; userIds: string[]; title: string; say: Notice["say"]; href: string };

const OFFICE: readonly Role[] = ["superadmin", "admin", "pa"];

interface LinkedPerson {
  userId: string;
  name: string;
  role: Role;
  chatId: string;
  lang: TgLang;
}

/** Linked chats whose account may use the bot now (same rules as the bot itself). */
async function usableLinks(): Promise<LinkedPerson[]> {
  const [links, policy] = await Promise.all([
    prisma.telegramLink.findMany({ include: { user: { select: { id: true, name: true, role: true, banned: true, twoFactorEnabled: true, locale: true, telegramLanguage: true } } } }),
    getTwoFactorPolicy(),
  ]);
  return links.flatMap((l) => {
    const role = telegramRole(l.user, policy);
    return role ? [{ userId: l.user.id, name: l.user.name, role, chatId: l.chatId, lang: accountLang(l.user) }] : [];
  });
}

async function eveningMessage(user: { id: string; role: Role; lang: TgLang }, date: string, now: Date): Promise<string> {
  const w = botWords(user.lang).evening;
  const ids = await executiveIdsFor(user);
  const executives = await prisma.executive.findMany({ where: { active: true, ...(ids === null ? {} : { id: { in: ids } }) }, orderBy: { name: "asc" }, select: { id: true, name: true, designation: true, defaultBufferMinutes: true } });
  const noon = new Date(`${date}T12:00:00+05:30`);
  const out = [w.title(user.lang === "en" ? formatLongDay(noon) : tgLongDay(noon, user.lang))];
  const title = (t: string) => oneLine(t).slice(0, 200);
  if (executives.length === 0) return `${out[0]}\n\n${botWords(user.lang).noExecutive}`;
  for (const e of executives) {
    const plan = await getDayPlan(e, date, chatViewer(user, user.lang));
    // Drafts were never on the schedule, so they are not "not marked"; a "Busy" one is not theirs to mark.
    const programmes = plan.programmes.filter((p) => p.status !== "DRAFT" && !p.masked);
    const events = await prisma.programmeStatusEvent.findMany({ where: { programmeId: { in: programmes.map((p) => p.id) } }, select: { programmeId: true, toStatus: true, createdAt: true } });
    const s = summariseDay(programmes.map((p) => ({ ...p, events: events.filter((x) => x.programmeId === p.id) })), now);
    const next = addDaysKey(date, 1);
    const nextPlan = await getDayPlan(e, next, chatViewer(user, user.lang));
    const tomorrow = nextPlan.analysis.programmes.find((p) => p.status !== "DRAFT");
    // For the office: has tomorrow been looked through?
    const checked = tomorrow && OFFICE.includes(user.role) ? await getDayConfirmation(e.id, next, chatViewer(user, user.lang), user.role).catch((err) => (console.error("Day confirmation could not be read:", err instanceof Error ? err.message : err), null)) : null;
    out.push(
      "",
      b(`👤 ${executiveLabel(e)}`),
      programmes.length === 0
        ? w.none
        : `${w.totals(s.totals.completed, s.totals.missed, s.totals.cancelledOrPostponed)}${s.totals.extended ? ` · ${w.ranOver(s.totals.extended, formatDuration(s.totals.extendedMinutes))}` : ""}`,
      ...s.rows.filter((r) => r.outcome === "in_progress").map((r) => w.stillGoing(title(r.title), formatTime(r.officialStart))),
      ...s.rows.filter((r) => r.outcome === "upcoming").map((r) => w.toCome(title(r.title), formatTime(r.officialStart))),
      ...s.rows.filter((r) => r.outcome === "missed").map((r) => w.notMarked(title(r.title), formatTime(r.officialStart))),
      tomorrow ? w.tomorrowFirst(formatTime(tomorrow.start), title(tomorrow.title), tomorrow.venueName ? title(tomorrow.venueName) : null) : w.tomorrowNone,
      ...(checked ? [checked.state === "confirmed" ? w.confirmed : checked.state === "changed" ? w.changedSince : w.notConfirmed] : []),
    );
  }
  return fitLines(out, 4000, "…");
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
      const me = { id: l.userId, role: l.role, lang: l.lang };
      const morning = reminderKey.morning(l.userId, today);
      if (morningDue && !logged.has(morning)) planned.push({ key: morning, kind: "morning", userId: l.userId, userName: l.name, chatId: l.chatId, text: `${botWords(l.lang).goodMorning}\n${await dayMessage(me, today)}` });
      const evening = reminderKey.evening(l.userId, today);
      if (eveningDue && !logged.has(evening) && (OFFICE.includes(l.role) || l.role === "executive")) {
        planned.push({ key: evening, kind: "evening", userId: l.userId, userName: l.name, chatId: l.chatId, text: await eveningMessage(me, today, now) });
      }
    }
  }

  const executives = await prisma.executive.findMany({
    where: { active: true },
    select: { id: true, name: true, designation: true, userId: true, defaultBufferMinutes: true, pas: { select: { userId: true, user: { select: { role: true, banned: true } } } } },
  });
  for (const e of executives) {
    // Only people who are PAs now (an assignment row can outlive a role change).
    const pas = e.pas.filter((a) => a.user.role === "pa" && !a.user.banned).map((a) => a.userId);
    const linkedPas = links.filter((l) => l.role === "pa" && pas.includes(l.userId));
    const seen = new Set<string>();
    for (const day of daysToPlan(now)) {
      // The worker sees the whole day; each reminder goes only to those who see that programme whole.
      const plan = await getDayPlan(e, day, "system");
      const day_ = plan.programmes.map((x) => ({ id: x.id, start: x.officialStart, privacy: x.privacy, status: x.status }));
      for (const p of plan.analysis.programmes) {
        if (seen.has(p.id)) continue;
        seen.add(p.id);
        const open = plan.programmes.find((x) => x.id === p.id)?.privacy === "OPEN";
        const seeing = (ids: string[]) => (open ? Promise.resolve(ids) : whoSees(p.id, ids));
        // Leave-by reminder: the shared rule between programmes (gap.leaveBy); before the first one, its planned leg.
        if (p.status === "PLANNED" || p.status === "CONFIRMED") {
          const journey = plan.journeys.find((j) => j.toProgrammeId === p.id && j.segments.length > 0);
          const gap = plan.analysis.gaps.find((g) => g.toId === p.id);
          const plannedDeparture = journey?.segments[0]?.departAt ?? null;
          const departAt = gap ? gap.leaveBy : plannedDeparture;
          if (departAt && departureDue(departAt, now, settings.departureLead)) {
            let to = await seeing([...new Set([...(e.userId ? [e.userId] : []), ...pas])]);
            // The leave-by time is worked out through the private programmes before it: only for those who see them.
            for (const id of privateBefore(day_, p.start, { drafts: true })) to = await whoSees(id, to);
            // The programme it is worked out from (one at the same minute too), or the trip it comes from (an earlier day's stay).
            if (gap) to = await whoSees(gap.fromId, to);
            else if (journey) to = await whoSeesJourney(journey.id, to);
            if (to.length > 0) {
              planned.push({
                // One reminder per programme slot: a changed estimate does not send a second one.
                key: reminderKey.departure(p.id, p.start),
                kind: "departure",
                userIds: to,
                // English for the dry run; each person gets it in their own language.
                title: `Leave by ${formatTime(departAt)} for “${p.title}”`,
                say: (t) => {
                  const w = t.messages.leave;
                  const time = formatTime(departAt);
                  const start = formatTime(p.start);
                  const planned = plannedDeparture && plannedDeparture.getTime() !== departAt.getTime() ? fmt(w.planned, { planned: formatTime(plannedDeparture), time }) : "";
                  const head = p.venueName ? fmt(w.bodyAt, { executive: executiveLabel(e), title: p.title, start, venue: p.venueName }) : fmt(w.body, { executive: executiveLabel(e), title: p.title, start });
                  return { title: fmt(w.title, { time, title: p.title }), body: `${head}${planned}${gap?.status === "conflict" ? w.short : ""}` };
                },
                href: `/programmes/${p.id}`,
              });
            }
          }
        }
        // Questions with buttons, to the executive's linked PAs. The first answer wins.
        const end = effectiveEnd(p);
        const allowed = new Set(open ? [] : await seeing(linkedPas.map((l) => l.userId)));
        const asked = open ? linkedPas : linkedPas.filter((l) => allowed.has(l.userId));
        if ((p.status === "PLANNED" || p.status === "CONFIRMED" || p.status === "EN_ROUTE") && questionDue(p.start, now)) {
          const ask = { programmeId: p.id, title: p.title, executive: executiveLabel(e), start: formatTime(p.start), venue: p.venueName ?? null, ended: end <= now };
          for (const l of asked) {
            const q = startQuestion(ask, l.lang);
            planned.push({ key: reminderKey.start(p.id, l.userId, p.start), kind: "start", userId: l.userId, userName: l.name, chatId: l.chatId, text: q.text, keyboard: q.keyboard });
          }
        } else if (p.status === "ONGOING" && questionDue(end, now)) {
          for (const l of asked) {
            const q = finishQuestion({ programmeId: p.id, title: p.title, executive: executiveLabel(e), end }, l.lang);
            planned.push({ key: reminderKey.finish(p.id, l.userId, end), kind: "finish", userId: l.userId, userName: l.name, chatId: l.chatId, text: q.text, keyboard: q.keyboard });
          }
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
        await notify(prisma, r.userIds, { kind: "reminder.departure", severity: "warning", href: r.href, say: r.say });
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
