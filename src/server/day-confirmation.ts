import "server-only";
import { prisma } from "@/lib/db";
import { confirmParts, confirmStateFor, onSchedule, type ConfirmState } from "@/lib/day-confirm";
import { peopleKey, personKey } from "@/lib/day-people";
import { istDayRange, parseDateKey } from "@/lib/time";
import { getDayPlan } from "@/server/day-plan";
import { fullWhere, journeyWhere, seesAllPrivate, type PlanViewer } from "@/server/programme-privacy";
import { driversOfDay } from "@/server/day-drivers";
import { estimateGaps } from "@/server/travel-estimates";
import { actorName } from "@/lib/hidden-admin";

// "Confirm this day" (day_confirmations). The caller has checked that the person may see this executive.

export interface DayConfirmationView {
  state: ConfirmState;
  /** What the page shows, sent back with the button; null when there is nothing to confirm. */
  fingerprint: string | null;
  /** Both parts of the day as it is now ("open:whole"), and whether this person sees it whole. */
  parts: { open: string | null; whole: string | null; stored: string };
  whole: boolean;
  by: string | null;
  at: Date | null;
}

/**
 * Worked out from the whole day whoever looks (getDayPlan "system"), so an Admin's confirmation and a
 * PA's are the same thing: a person not given a private programme confirms and compares the open part
 * only, and never sees a change to what they cannot see.
 */
export async function getDayConfirmation(executiveId: string, date: string, viewer: PlanViewer, viewerRole: string | null): Promise<DayConfirmationView> {
  const where = { executiveId, date: parseDateKey(date)! };
  const executive = await prisma.executive.findUniqueOrThrow({ where: { id: executiveId }, select: { id: true, defaultBufferMinutes: true } });
  const plan = await getDayPlan(executive, date, "system");
  const on = plan.programmes.filter(onSchedule);
  // A draft in between splits a pair of neighbours: without it, the office's own travel time counts again.
  const estimates = plan.programmes.some((p) => p.status === "DRAFT") ? estimateGaps(on.map((p) => ({ id: p.id, start: p.officialStart, status: p.status, venueId: p.venueId, venue: p.venue })), plan.planned) : plan.estimates;
  const { start, end } = istDayRange(date);
  // Trips of this day can link to a programme of another day: its privacy counts too.
  const linkedIds = [...new Set(plan.journeys.flatMap((j) => [j.fromProgrammeId, j.toProgrammeId]).filter((x): x is string => x !== null && !plan.programmes.some((p) => p.id === x)))];
  const [own, people, row, drivers, unseen, unseenTrips, linked] = await Promise.all([
    estimates,
    prisma.dayPerson.findMany({ where, select: { userId: true, driverId: true, startsAt: true, endsAt: true } }),
    prisma.dayConfirmation.findUnique({ where: { executiveId_date: where }, select: { fingerprint: true, confirmedAt: true, confirmedBy: { select: { name: true, role: true } } } }),
    driversOfDay(date, [executiveId]),
    // Private programmes of the day this person does not see whole.
    seesAllPrivate(viewer) ? 0 : prisma.programme.count({ where: { executiveId, officialStart: { gte: start, lt: end }, privacy: { not: "OPEN" }, NOT: fullWhere(viewer) } }),
    // Trips of this day to or from a private programme (of any day) this person does not see whole.
    seesAllPrivate(viewer) || plan.journeys.length === 0 ? 0 : prisma.journey.count({ where: { id: { in: plan.journeys.map((j) => j.id) }, NOT: journeyWhere(viewer) } }),
    linkedIds.length ? prisma.programme.findMany({ where: { id: { in: linkedIds }, privacy: "OPEN" }, select: { id: true } }) : [],
  ]);
  const driver = drivers.get(executiveId)?.driver;
  const open = new Set([...plan.programmes.filter((p) => p.privacy === "OPEN").map((p) => p.id), ...linked.map((p) => p.id)]);
  const parts = confirmParts({ ...plan, estimates: own }, open, peopleKey(people.map((p) => ({ key: personKey(p), from: p.startsAt, until: p.endsAt }))) + (driver ? ` drives:${driver.id}` : ""));
  const whole = unseen === 0 && unseenTrips === 0;
  return { state: confirmStateFor(row?.fingerprint ?? null, parts, whole), fingerprint: whole ? parts.whole : parts.open, parts, whole, by: actorName(row?.confirmedBy, viewerRole), at: row?.confirmedAt ?? null };
}
