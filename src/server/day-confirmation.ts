import "server-only";
import { prisma } from "@/lib/db";
import { confirmState, dayFingerprint, onSchedule, type ConfirmState } from "@/lib/day-confirm";
import { peopleKey, personKey } from "@/lib/day-people";
import { parseDateKey } from "@/lib/time";
import type { DayPlan } from "@/server/day-plan";
import { estimateGaps } from "@/server/travel-estimates";

// "Confirm this day" (day_confirmations). The caller has checked that the person may see this executive.

export interface DayConfirmationView {
  state: ConfirmState;
  /** What the page shows, sent back with the button; null when there is nothing to confirm. */
  fingerprint: string | null;
  by: string | null;
  at: Date | null;
}

export async function getDayConfirmation(executiveId: string, date: string, plan: DayPlan): Promise<DayConfirmationView> {
  const where = { executiveId, date: parseDateKey(date)! };
  const on = plan.programmes.filter(onSchedule);
  // A draft in between splits a pair of neighbours: without it, the office's own travel time counts again.
  const estimates = plan.programmes.some((p) => p.status === "DRAFT") ? estimateGaps(on.map((p) => ({ id: p.id, start: p.officialStart, status: p.status, venueId: p.venueId, venue: p.venue })), plan.planned) : plan.estimates;
  const [own, people, row] = await Promise.all([
    estimates,
    prisma.dayPerson.findMany({ where, select: { userId: true, driverId: true, startsAt: true, endsAt: true } }),
    prisma.dayConfirmation.findUnique({ where: { executiveId_date: where }, select: { fingerprint: true, confirmedAt: true, confirmedBy: { select: { name: true } } } }),
  ]);
  const fingerprint = dayFingerprint({ ...plan, estimates: own }, peopleKey(people.map((p) => ({ key: personKey(p), from: p.startsAt, until: p.endsAt }))));
  return { state: confirmState(row?.fingerprint ?? null, fingerprint), fingerprint, by: row?.confirmedBy?.name ?? null, at: row?.confirmedAt ?? null };
}
