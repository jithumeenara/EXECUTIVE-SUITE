import "server-only";
import { prisma } from "@/lib/db";
import { analyseDay, gapKey, journeyTravelMinutes, type PlanJourney, type PlanProgramme } from "@/lib/conflicts";
import { estimateGaps } from "@/server/travel-estimates";
import { istDateKey, istDayRange } from "@/lib/time";
import { legTimes, type LegForDelay } from "@/lib/leg-delay";
import { getTravelDefaults } from "@/server/system-settings";
import type { TravelDefaults } from "@/lib/travel-defaults";

/** When a trip is expected to arrive: its last leg, with delays said so far carried over (src/lib/leg-delay.ts). */
function expectedArrival(j: { plannedArrival: Date; segments: LegForDelay[] }, d: TravelDefaults): Date {
  return legTimes(j.segments, d).at(-1)?.expectedArrive ?? j.plannedArrival;
}

/** Everything needed to show one executive's day: programmes, journeys and the conflict analysis. */
export async function getDayPlan(executive: { id: string; defaultBufferMinutes: number }, dateKey: string) {
  const { start, end } = istDayRange(dateKey);

  const programmes = await prisma.programme.findMany({
    where: { executiveId: executive.id, officialStart: { gte: start, lt: end } },
    include: { venue: true, breakAfter: { select: { minutes: true, place: true } } },
    orderBy: { officialStart: "asc" },
  });
  const ids = programmes.map((p) => p.id);

  const journeys = await prisma.journey.findMany({
    where: {
      executiveId: executive.id,
      status: { not: "CANCELLED" },
      OR: [{ fromProgrammeId: { in: ids } }, { toProgrammeId: { in: ids } }, { plannedDeparture: { gte: start, lt: end } }],
    },
    include: { segments: { orderBy: { position: "asc" } } },
    orderBy: { plannedDeparture: "asc" },
  });

  const planProgrammes: PlanProgramme[] = programmes.map((p) => ({
    id: p.id,
    title: p.title,
    start: p.officialStart,
    officialEnd: p.officialEnd,
    expectedEnd: p.expectedEnd,
    venueId: p.venueId,
    venueName: p.venue?.name ?? null,
    status: p.status,
    breakAfterMinutes: p.breakAfter?.minutes ?? null,
  }));

  const defaults = await getTravelDefaults();
  const planJourneys: PlanJourney[] = journeys.map((j) => {
    const first = j.segments[0];
    const last = j.segments[j.segments.length - 1];
    return {
      id: j.id,
      fromProgrammeId: j.fromProgrammeId,
      toProgrammeId: j.toProgrammeId,
      departAt: first?.departAt ?? j.plannedDeparture,
      arriveAt: last ? expectedArrival(j, defaults) : j.plannedArrival,
      travelMinutes: journeyTravelMinutes(j),
      byRoad: j.segments.length > 0 && j.segments.every((s) => s.mode.startsWith("ROAD_")),
    };
  });

  const planned = new Set(planJourneys.filter((j) => j.fromProgrammeId && j.toProgrammeId).map((j) => gapKey(j.fromProgrammeId!, j.toProgrammeId!)));
  const estimates = await estimateGaps(
    programmes.map((p) => ({ id: p.id, start: p.officialStart, status: p.status, venueId: p.venueId, venue: p.venue })),
    planned,
  );
  const analysis = analyseDay(planProgrammes, planJourneys, executive.defaultBufferMinutes, estimates);
  return { programmes, journeys, analysis, planJourneys, planProgrammes, estimates, planned };
}

export type DayPlan = Awaited<ReturnType<typeof getDayPlan>>;

export const NEW_PROGRAMME_ID = "new-programme";

/**
 * Checks a programme time before it is saved: the other programmes that day and the issues the new or
 * changed programme would cause. Used by the form preview and enforced again by saveProgramme.
 */
export async function checkProgrammeSlot(
  executive: { id: string; defaultBufferMinutes: number },
  slot: { id?: string | null; title: string; start: Date; end: Date; venueId: string | null },
) {
  const dateKey = istDateKey(slot.start);
  const { start, end } = istDayRange(dateKey);
  const candidateId = slot.id ?? NEW_PROGRAMME_ID;

  const [others, venue, ownBreak] = await Promise.all([
    prisma.programme.findMany({
      where: {
        executiveId: executive.id,
        ...(slot.id ? { id: { not: slot.id } } : {}),
        // That day, and whatever goes on at the same time on the other side of midnight.
        OR: [
          { officialStart: { gte: start, lt: end } },
          { officialStart: { lt: slot.end }, OR: [{ officialEnd: { gt: slot.start } }, { expectedEnd: { gt: slot.start } }] },
        ],
      },
      include: { venue: true, breakAfter: { select: { minutes: true } } },
      orderBy: { officialStart: "asc" },
    }),
    slot.venueId ? prisma.venue.findUnique({ where: { id: slot.venueId } }) : null,
    slot.id ? prisma.programmeBreak.findUnique({ where: { programmeId: slot.id }, select: { minutes: true } }) : null,
  ]);
  const ids = [...others.map((p) => p.id), ...(slot.id ? [slot.id] : [])];
  const journeys = await prisma.journey.findMany({
    where: {
      executiveId: executive.id,
      status: { not: "CANCELLED" },
      // Trips of these programmes, and any other trip going on at that time.
      OR: [{ fromProgrammeId: { in: ids } }, { toProgrammeId: { in: ids } }, { plannedDeparture: { lt: slot.end }, plannedArrival: { gt: slot.start } }],
    },
    include: { segments: { orderBy: { position: "asc" } } },
  });

  const all = [
    ...others.map((p) => ({ id: p.id, title: p.title, start: p.officialStart, officialEnd: p.officialEnd, expectedEnd: p.expectedEnd, venueId: p.venueId, venueName: p.venue?.name ?? null, status: p.status, venue: p.venue, breakAfterMinutes: p.breakAfter?.minutes ?? null })),
    { id: candidateId, title: slot.title || "This programme", start: slot.start, officialEnd: slot.end, expectedEnd: null, venueId: slot.venueId, venueName: venue?.name ?? null, status: "PLANNED" as const, venue, breakAfterMinutes: ownBreak?.minutes ?? null },
  ];
  const defaults = await getTravelDefaults();
  const planJourneys: PlanJourney[] = journeys.map((j) => ({
    id: j.id,
    fromProgrammeId: j.fromProgrammeId,
    toProgrammeId: j.toProgrammeId,
    departAt: j.segments[0]?.departAt ?? j.plannedDeparture,
    arriveAt: expectedArrival(j, defaults),
    travelMinutes: journeyTravelMinutes(j),
    byRoad: j.segments.length > 0 && j.segments.every((s) => s.mode.startsWith("ROAD_")),
  }));
  const planned = new Set(planJourneys.filter((j) => j.fromProgrammeId && j.toProgrammeId).map((j) => gapKey(j.fromProgrammeId!, j.toProgrammeId!)));
  const estimates = await estimateGaps(all, planned);
  const analysis = analyseDay(all, planJourneys, executive.defaultBufferMinutes, estimates);

  return {
    dateKey,
    others: others.map((p) => ({ id: p.id, title: p.title, start: p.officialStart, end: p.expectedEnd && p.expectedEnd > p.officialEnd ? p.expectedEnd : p.officialEnd, venueName: p.venue?.name ?? null, status: p.status })),
    issues: analysis.issues.filter((i) => i.programmeIds.includes(candidateId)),
    gaps: analysis.gaps.filter((g) => g.fromId === candidateId || g.toId === candidateId),
  };
}
