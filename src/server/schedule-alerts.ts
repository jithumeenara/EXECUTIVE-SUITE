import "server-only";
import { prisma } from "@/lib/db";
import type { Tx } from "@/lib/audit";
import { ESCALATE_LOOKBACK_HOURS, TASK_REMINDER_MIN, atRiskKey, atRiskProgrammes, escalationKey, isNearTerm, oneLine, taskReminderKey, tasksDueSoon, unmarkedProgrammes } from "@/lib/schedule-alerts";
import { analyseDay } from "@/lib/conflicts";
import { istMinuteOfDay } from "@/lib/reminders";
import { addDaysKey, formatDuration, formatTime, istDateKey } from "@/lib/time";
import { getDayPlan } from "@/server/day-plan";
import { getTravelDefaults } from "@/server/system-settings";
import { fmt, type Locale } from "@/i18n";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { lengthText } from "@/lib/slot-text";
import { notify } from "@/server/notices";
import { keepSeeing, whoSees } from "@/server/programme-privacy";
import { privateBefore, type Privacy } from "@/lib/programme-privacy";
import { executiveLabel } from "@/lib/executive-label";

/** The words of an alert in one language: the title defaults to "Schedule change: <title>". */
export type AlertWords = (t: Dictionary, locale: Locale) => { title?: string; body: string };

/**
 * Tells the executive and their PAs that a programme in the next 48 hours changed (bell, and
 * Telegram for those linked: title and link only). The person who made the change is not told.
 * Runs inside the caller's transaction, so the alert exists only if the change does.
 */
export async function alertScheduleChange(
  tx: Tx,
  change: {
    executiveId: string;
    programmeId: string | null;
    title: string;
    /** Old and new starts; the alert goes out if either is within the window. */
    starts: (Date | null | undefined)[];
    /** "Moved to Fri 12 Dec, 11:00–12:00 (1 h)", "Cancelled. Reason: …", in each person's language. No phone numbers. */
    say: AlertWords;
    /** Who made the change (not told); null for the system (at-risk alerts). */
    actorId: string | null;
    severity?: "info" | "warning" | "critical";
    /** People already told about this change some other way. */
    skip?: string[];
    /** Announce even outside the 48-hour window (approved changes of confirmed programmes). */
    always?: boolean;
    kind?: string;
    /** A deleted programme's privacy, read before it went (otherwise read from `programmeId`). */
    privacy?: { privacy: Privacy; chosen: string[] };
    /** The programme whose privacy counts when the alert links nowhere (moved to another executive). */
    about?: string;
    /** Private programmes the alert's times pass through (a forecast): only those who see them whole are told. */
    alsoSee?: string[];
  },
) {
  if (!change.always && !isNearTerm(change.starts)) return 0;
  const [executive, pas] = await Promise.all([
    tx.executive.findUnique({ where: { id: change.executiveId }, select: { user: { select: { id: true, role: true, banned: true } } } }),
    tx.executiveAssignment.findMany({ where: { executiveId: change.executiveId, user: { role: "pa", ...notBanned } }, select: { userId: true } }),
  ]);
  const executiveUser = executive?.user && executive.user.role === "executive" && !executive.user.banned ? executive.user.id : null;
  const skip = new Set([change.actorId, ...(change.skip ?? [])].filter(Boolean));
  const everyone = [...new Set([executiveUser, ...pas.map((a) => a.userId)].filter((id): id is string => Boolean(id) && !skip.has(id!)))];
  // A private programme is told only to those who see it whole (src/server/programme-privacy.ts).
  let to = change.privacy ? await keepSeeing(change.privacy, everyone, tx) : (change.about ?? change.programmeId) ? await whoSees((change.about ?? change.programmeId)!, everyone, tx) : everyone;
  for (const id of change.alsoSee ?? []) to = await whoSees(id, to, tx);
  if (to.length === 0) return 0;
  return notify(tx, to, {
    kind: change.kind ?? "programme.schedule_change",
    severity: change.severity ?? "warning",
    href: change.programmeId ? `/programmes/${change.programmeId}` : "/calendar",
    say: (t, locale) => {
      const w = change.say(t, locale);
      return { title: w.title ?? fmt(t.messages.schedule.title, { title: change.title }), body: w.body };
    },
  });
}

/**
 * Worker job (every minute): programmes the forecast says will start late (running over, travel)
 * within the next hours. The executive and the PAs are told once per programme and delay step.
 * Nothing is moved: official times stay as they are.
 */
export async function runAtRiskAlerts(now = new Date()): Promise<number> {
  const executives = await prisma.executive.findMany({ where: { active: true }, select: { id: true, defaultBufferMinutes: true } });
  let sent = 0;
  for (const e of executives) {
    // One executive's problem must not stop the alerts of the others.
    try {
      for (const r of await firmRisks(e, now)) {
        sent += await prisma.$transaction(async (tx) => {
          // Claimed in the same transaction: if sending fails, the next minute tries again.
          const claimed = await tx.reminderLog.createMany({ data: [{ key: atRiskKey(r) }], skipDuplicates: true });
          if (claimed.count === 0) return 0;
          return alertScheduleChange(tx, {
            executiveId: e.id,
            programmeId: r.id,
            title: r.title,
            starts: [r.start],
            kind: "programme.at_risk",
            severity: r.lateMinutes >= 30 ? "critical" : "warning",
            say: (t, locale) => {
              const w = t.messages.late;
              return {
                title: fmt(w.title, { title: r.title }),
                body: fmt(w.body, {
                  expected: formatTime(r.expectedStart),
                  late: lengthText(r.lateMinutes, locale),
                  start: formatTime(r.start),
                  why: r.causeTitle ? fmt(w.because, { cause: r.causeTitle }) : w.travel,
                }),
              };
            },
            actorId: null,
            // The forecast runs through the private programmes before it: only those who see them are told.
            alsoSee: r.alsoSee,
          });
        });
      }
    } catch (err) {
      console.error("At-risk check failed for one executive:", err instanceof Error ? err.message : err);
    }
  }
  return sent;
}

/** Days to look at: today, and tomorrow from 20:00 IST (the look-ahead crosses midnight). */
function riskDays(now: Date) {
  return [istDateKey(now), ...(istMinuteOfDay(now) >= 20 * 60 ? [addDaysKey(istDateKey(now), 1)] : [])];
}

/** The day's clash analysis and forecast without drafts: a tentative draft must not make others late. */
async function firmAnalysis(e: { id: string; defaultBufferMinutes: number }, day: string) {
  // The worker decides with the whole day; alertScheduleChange tells only those who see the programme.
  const plan = await getDayPlan(e, day, "system");
  const day_ = plan.programmes.map((p) => ({ id: p.id, start: p.officialStart, privacy: p.privacy, status: p.status }));
  return { open: new Set(plan.programmes.filter((p) => p.privacy === "OPEN").map((p) => p.id)), privateBefore: (start: Date) => privateBefore(day_, start), ...analyseDay(plan.planProgrammes.filter((p) => p.status !== "DRAFT"), plan.planJourneys, e.defaultBufferMinutes, plan.estimates) };
}

/** At-risk programmes from a forecast without drafts: a tentative draft must not make others "late". */
async function firmRisks(e: { id: string; defaultBufferMinutes: number }, now: Date) {
  const out = [];
  for (const day of riskDays(now)) {
    const a = await firmAnalysis(e, day);
    out.push(...atRiskProgrammes(a, now, a.open).map((r) => ({ ...r, alsoSee: a.privateBefore(r.start) })));
  }
  return out;
}

/** Dry run for scripts/reminders-check.ts: the at-risk alerts that would go out at `now`. */
export async function previewAtRisk(now: Date) {
  const executives = await prisma.executive.findMany({ where: { active: true }, select: { id: true, name: true, designation: true, defaultBufferMinutes: true } });
  const out: { executive: string; title: string; text: string; alreadySent: boolean }[] = [];
  for (const e of executives) {
    for (const r of await firmRisks(e, now)) {
      const sent = await prisma.reminderLog.findUnique({ where: { key: atRiskKey(r) }, select: { key: true } });
      out.push({ executive: executiveLabel(e), title: r.title, text: `expected ${formatTime(r.expectedStart)} (${formatDuration(r.lateMinutes)} late)`, alreadySent: Boolean(sent) });
    }
  }
  return out;
}

const UNMARKED: ("PLANNED" | "CONFIRMED" | "EN_ROUTE")[] = ["PLANNED", "CONFIRMED", "EN_ROUTE"];
const notBanned = { OR: [{ banned: false }, { banned: null }] };

/**
 * Programmes nobody marked as started, with the forecast start (running over and travel carried
 * from earlier programmes). Shared by the worker job and the dry run, so both list the same.
 */
async function unmarkedNow(now: Date) {
  const rows = await prisma.programme.findMany({
    where: { status: { in: UNMARKED }, officialStart: { gte: new Date(now.getTime() - ESCALATE_LOOKBACK_HOURS * 3600_000), lte: now }, executive: { active: true } },
    select: { id: true, title: true, officialStart: true, status: true, executiveId: true, executive: { select: { name: true, designation: true, defaultBufferMinutes: true } } },
  });
  const expected = new Map<string, Date>();
  // The private programmes each forecast passes through: its expected time is told only to those who see them.
  const through = new Map<string, string[]>();
  const days = new Map<string, { id: string; defaultBufferMinutes: number; day: string }>();
  for (const r of rows) {
    const day = istDateKey(r.officialStart);
    days.set(`${r.executiveId}:${day}`, { id: r.executiveId, defaultBufferMinutes: r.executive.defaultBufferMinutes, day });
  }
  for (const d of days.values()) {
    try {
      const analysis = await firmAnalysis(d, d.day);
      for (const [id, f] of Object.entries(analysis.forecast)) expected.set(id, f.start);
      for (const r of rows) if (r.executiveId === d.id && istDateKey(r.officialStart) === d.day) through.set(r.id, analysis.privateBefore(r.officialStart));
    } catch (err) {
      // Without a forecast the official start is used: an alert too early beats none.
      console.error("Forecast failed for one executive day:", err instanceof Error ? err.message : err);
    }
  }
  return unmarkedProgrammes(rows.map((r) => ({ ...r, start: r.officialStart, expectedStart: expected.get(r.id) ?? null })), now, (await getTravelDefaults()).escalateMinutes).map((p) => ({ ...p, through: through.get(p.id) ?? [] }));
}

/** The "not marked" notice; `expected` (a forecast later than the official start) only for those who may know it. */
function notifyUnmarked(tx: Tx, to: string[], p: { id: string; title: string; officialStart: Date; executive: { name: string; designation: string | null } }, expected: Date | null) {
  return notify(tx, to, {
    kind: "programme.unmarked",
    severity: "warning",
    href: `/programmes/${p.id}`,
    say: (t) => {
      const w = t.messages.unmarked;
      return {
        title: fmt(w.title, { title: p.title }),
        body: fmt(w.body, { executive: executiveLabel(p.executive), start: formatTime(p.officialStart), late: expected ? fmt(w.late, { time: formatTime(expected) }) : "" }),
      };
    },
  });
}

/**
 * Worker job (every minute): a programme nobody marked as started 30 minutes after its (forecast)
 * start goes to the Lead PAs (Admin) and the executive's Primary PA, once per programme slot.
 * Nothing changes by itself: they open it and record what happened.
 */
export async function runEscalations(now = new Date()): Promise<number> {
  const due = await unmarkedNow(now);
  if (due.length === 0) return 0;
  const leads = await prisma.user.findMany({ where: { role: "admin", ...notBanned }, select: { id: true } });
  let sent = 0;
  for (const p of due) {
    try {
      sent += await prisma.$transaction(async (tx) => {
        // Checked again here: someone may have marked it a moment ago.
        const still = await tx.programme.count({ where: { id: p.id, status: { in: UNMARKED }, officialStart: p.officialStart } });
        if (still === 0) return 0;
        const claimed = await tx.reminderLog.createMany({ data: [{ key: escalationKey(p) }], skipDuplicates: true });
        if (claimed.count === 0) return 0;
        const primary = await tx.executiveAssignment.findMany({ where: { executiveId: p.executiveId, role: "PRIMARY", user: { role: "pa", ...notBanned } }, select: { userId: true } });
        // A private programme: only those who see it whole are told.
        const to = await whoSees(p.id, [...new Set([...leads.map((u) => u.id), ...primary.map((a) => a.userId)])], tx);
        if (to.length === 0) return 0;
        const expected = p.expectedStart && p.expectedStart > p.officialStart ? p.expectedStart : null;
        // The expected time passes through earlier private programmes: told only to those who see them.
        let told = to;
        for (const id of expected ? p.through : []) told = await whoSees(id, told, tx);
        const withoutTime = to.filter((id) => !told.includes(id));
        const quiet = withoutTime.length > 0 ? await notifyUnmarked(tx, withoutTime, p, null) : 0;
        return (told.length > 0 ? await notifyUnmarked(tx, told, p, expected) : 0) + quiet;
      });
    } catch (err) {
      console.error("Escalation failed for one programme:", err instanceof Error ? err.message : err);
    }
  }
  return sent;
}

/** Tasks to remind about now (not done, assignee not blocked). Shared by the worker job and the dry run. */
async function tasksNow(now: Date) {
  const rows = await prisma.task.findMany({
    where: { status: { not: "DONE" }, assigneeId: { not: null }, dueAt: { gt: new Date(now.getTime() - 5 * 60_000), lte: new Date(now.getTime() + TASK_REMINDER_MIN * 60_000) }, assignee: notBanned },
    select: { id: true, title: true, dueAt: true, status: true, assigneeId: true, priority: true },
  });
  return tasksDueSoon(rows, now).map((t) => ({ ...t, dueAt: t.dueAt!, assigneeId: t.assigneeId! }));
}

/**
 * Worker job (every minute): the assignee hears about a task 30 minutes before it is due, once per
 * due time and assignee. The title of the alert carries only the time (it is forwarded to Telegram);
 * the task's own words stay in the app.
 */
export async function runTaskReminders(now = new Date()): Promise<number> {
  let sent = 0;
  for (const t of await tasksNow(now)) {
    try {
      sent += await prisma.$transaction(async (tx) => {
        const claimed = await tx.reminderLog.createMany({ data: [{ key: taskReminderKey(t) }], skipDuplicates: true });
        if (claimed.count === 0) return 0;
        return notify(tx, [t.assigneeId], {
          kind: "task.due",
          severity: t.priority === "HIGH" ? "warning" : "info",
          href: "/tasks",
          say: (d) => ({ title: fmt(d.messages.task.title, { time: formatTime(t.dueAt) }), body: fmt(d.messages.task.body, { title: oneLine(t.title).slice(0, 200) }) }),
        });
      });
    } catch (err) {
      console.error("Task reminder failed:", err instanceof Error ? err.message : err);
    }
  }
  return sent;
}

/** Dry run: escalations and task reminders that would go out at `now` (nothing is written). */
export async function previewEscalationsAndTasks(now: Date) {
  const unmarked = await unmarkedNow(now);
  const due = await tasksNow(now);
  const keys = [...unmarked.map(escalationKey), ...due.map(taskReminderKey)];
  const done = new Set((await prisma.reminderLog.findMany({ where: { key: { in: keys } }, select: { key: true } })).map((r) => r.key));
  return [
    ...unmarked.map((p) => ({ kind: "escalate", text: `Not marked: ${p.title} (due ${formatTime(p.officialStart)}${p.expectedStart && p.expectedStart > p.officialStart ? `, expected ${formatTime(p.expectedStart)}` : ""})`, alreadySent: done.has(escalationKey(p)) })),
    ...due.map((t) => ({ kind: "task", text: `Task due ${formatTime(t.dueAt)}: ${t.title}`, alreadySent: done.has(taskReminderKey(t)) })),
  ];
}
