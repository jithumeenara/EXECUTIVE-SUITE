import "server-only";
import { prisma } from "@/lib/db";
import type { Tx } from "@/lib/audit";
import { atRiskKey, atRiskProgrammes, isNearTerm, oneLine } from "@/lib/schedule-alerts";
import { analyseDay } from "@/lib/conflicts";
import { istMinuteOfDay } from "@/lib/reminders";
import { addDaysKey, formatDuration, formatTime, istDateKey } from "@/lib/time";
import { getDayPlan } from "@/server/day-plan";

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
    /** "Moved to Fri 12 Dec, 11:00–12:00 (1 h)", "Cancelled. Reason: …". No phone numbers. */
    body: string;
    /** Who made the change (not told); null for the system (at-risk alerts). */
    actorId: string | null;
    severity?: "info" | "warning" | "critical";
    /** People already told about this change some other way. */
    skip?: string[];
    /** Announce even outside the 48-hour window (approved changes of confirmed programmes). */
    always?: boolean;
    /** Defaults to "Schedule change: <title>". */
    heading?: string;
    kind?: string;
  },
) {
  if (!change.always && !isNearTerm(change.starts)) return 0;
  const notBanned = { OR: [{ banned: false }, { banned: null }] };
  const [executive, pas] = await Promise.all([
    tx.executive.findUnique({ where: { id: change.executiveId }, select: { user: { select: { id: true, role: true, banned: true } } } }),
    tx.executiveAssignment.findMany({ where: { executiveId: change.executiveId, user: { role: "pa", ...notBanned } }, select: { userId: true } }),
  ]);
  const executiveUser = executive?.user && executive.user.role === "executive" && !executive.user.banned ? executive.user.id : null;
  const skip = new Set([change.actorId, ...(change.skip ?? [])].filter(Boolean));
  const to = [...new Set([executiveUser, ...pas.map((a) => a.userId)].filter((id): id is string => Boolean(id) && !skip.has(id!)))];
  if (to.length === 0) return 0;
  await tx.notification.createMany({
    data: to.map((userId) => ({
      userId,
      kind: change.kind ?? "programme.schedule_change",
      severity: change.severity ?? "warning",
      title: oneLine(change.heading ?? `Schedule change: ${change.title}`).slice(0, 250),
      body: change.body.slice(0, 1000),
      href: change.programmeId ? `/programmes/${change.programmeId}` : "/calendar",
    })),
  });
  return to.length;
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
        const why = r.causeTitle ? ` because “${r.causeTitle}” is running over or the travel takes longer` : " (travel takes longer than the time between programmes)";
        sent += await prisma.$transaction(async (tx) => {
          // Claimed in the same transaction: if sending fails, the next minute tries again.
          const claimed = await tx.reminderLog.createMany({ data: [{ key: atRiskKey(r) }], skipDuplicates: true });
          if (claimed.count === 0) return 0;
          return alertScheduleChange(tx, {
            executiveId: e.id,
            programmeId: r.id,
            title: r.title,
            starts: [r.start],
            heading: `May be late: ${r.title}`,
            kind: "programme.at_risk",
            severity: r.lateMinutes >= 30 ? "critical" : "warning",
            body: `Expected to start about ${formatTime(r.expectedStart)}, ${formatDuration(r.lateMinutes)} after the official ${formatTime(r.start)}${why}. Official times stay as they are: tell the organisers if needed.`,
            actorId: null,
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

/** At-risk programmes from a forecast without drafts: a tentative draft must not make others "late". */
async function firmRisks(e: { id: string; defaultBufferMinutes: number }, now: Date) {
  const out = [];
  for (const day of riskDays(now)) {
    const plan = await getDayPlan(e, day);
    const firm = analyseDay(plan.planProgrammes.filter((p) => p.status !== "DRAFT"), plan.planJourneys, e.defaultBufferMinutes, plan.estimates);
    out.push(...atRiskProgrammes(firm, now));
  }
  return out;
}

/** Dry run for scripts/reminders-check.ts: the at-risk alerts that would go out at `now`. */
export async function previewAtRisk(now: Date) {
  const executives = await prisma.executive.findMany({ where: { active: true }, select: { id: true, name: true, defaultBufferMinutes: true } });
  const out: { executive: string; title: string; text: string; alreadySent: boolean }[] = [];
  for (const e of executives) {
    for (const r of await firmRisks(e, now)) {
      const sent = await prisma.reminderLog.findUnique({ where: { key: atRiskKey(r) }, select: { key: true } });
      out.push({ executive: e.name, title: r.title, text: `expected ${formatTime(r.expectedStart)} (${formatDuration(r.lateMinutes)} late)`, alreadySent: Boolean(sent) });
    }
  }
  return out;
}
