import "server-only";
import { prisma } from "@/lib/db";
import { analyseDay, gapKey, journeyTravelMinutes, type PlanJourney, type PlanProgramme } from "@/lib/conflicts";
import { estimateGaps } from "@/server/travel-estimates";
import { istDateKey, istDayRange } from "@/lib/time";
import { legTimes, type LegForDelay } from "@/lib/leg-delay";
import { getTravelDefaults } from "@/server/system-settings";
import type { TravelDefaults } from "@/lib/travel-defaults";
import { BUSY_STATUSES, journeyWhere, shownWhere, viewOf, type PlanViewer } from "@/server/programme-privacy";
import { busyId, isBusyId } from "@/lib/programme-privacy";
export { isBusyId };

/** When a trip is expected to arrive: its last leg, with delays said so far carried over (src/lib/leg-delay.ts). */
function expectedArrival(j: { plannedArrival: Date; segments: LegForDelay[] }, d: TravelDefaults): Date {
  return legTimes(j.segments, d).at(-1)?.expectedArrive ?? j.plannedArrival;
}

const KEEPS_BUSY = new Set<string>(BUSY_STATUSES);

/**
 * Everything needed to show one executive's day: programmes, journeys and the conflict analysis, as
 * `viewer` may see it (src/server/programme-privacy.ts). A private programme they were not given is
 * left out (HIDDEN) or stands as "Busy": its time only, under a made-up id, `masked: true`, so no title,
 * place, notes or trip of it reaches them. "system" (the worker deciding, never showing) sees all.
 */
export async function getDayPlan(executive: { id: string; defaultBufferMinutes: number }, dateKey: string, viewer: PlanViewer) {
  const { start, end } = istDayRange(dateKey);

  const rows = await prisma.programme.findMany({
    where: { executiveId: executive.id, officialStart: { gte: start, lt: end }, ...shownWhere(viewer) },
    include: { venue: true, breakAfter: { select: { minutes: true, place: true } }, access: { select: { userId: true } } },
    orderBy: { officialStart: "asc" },
  });
  let busy = 0;
  const programmes = rows.flatMap(({ access, ...p }) => {
    const view = viewOf(viewer, { privacy: p.privacy, access });
    if (view === "full") return [{ ...p, masked: false }];
    if (view === "none" || !KEEPS_BUSY.has(p.status)) return [];
    busy += 1;
    const title = viewer === "system" ? p.title : (viewer.busyTitle ?? "Busy");
    return [{ ...p, id: busyId(busy), title, description: null, notes: null, venueId: null, venue: null, breakAfter: null, kind: "OFFICIAL" as const, status: "CONFIRMED" as const, createdById: null, updatedById: null, version: 0, masked: true }];
  });
  const ids = programmes.filter((p) => !p.masked).map((p) => p.id);

  const journeys = await prisma.journey.findMany({
    where: {
      executiveId: executive.id,
      status: { not: "CANCELLED" },
      ...journeyWhere(viewer),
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
  viewer: PlanViewer,
) {
  const dateKey = istDateKey(slot.start);
  const { start, end } = istDayRange(dateKey);
  const candidateId = slot.id ?? NEW_PROGRAMME_ID;

  const [rows, venue, ownBreak] = await Promise.all([
    prisma.programme.findMany({
      where: {
        executiveId: executive.id,
        ...(slot.id ? { id: { not: slot.id } } : {}),
        // A HIDDEN programme the person was not given is not there for them at all, not even as a clash.
        AND: [shownWhere(viewer)],
        // That day, and whatever goes on at the same time on the other side of midnight.
        OR: [
          { officialStart: { gte: start, lt: end } },
          { officialStart: { lt: slot.end }, OR: [{ officialEnd: { gt: slot.start } }, { expectedEnd: { gt: slot.start } }] },
        ],
      },
      include: { venue: true, breakAfter: { select: { minutes: true } }, access: { select: { userId: true } } },
      orderBy: { officialStart: "asc" },
    }),
    slot.venueId ? prisma.venue.findUnique({ where: { id: slot.venueId } }) : null,
    slot.id ? prisma.programmeBreak.findUnique({ where: { programmeId: slot.id }, select: { minutes: true } }) : null,
  ]);
  let busy = 0;
  const others = rows.flatMap(({ access, ...p }) => {
    const view = viewOf(viewer, { privacy: p.privacy, access });
    if (view === "full") return [p];
    if (view === "none" || !KEEPS_BUSY.has(p.status)) return [];
    busy += 1;
    return [{ ...p, id: busyId(busy), title: viewer === "system" ? p.title : (viewer.busyTitle ?? "Busy"), venueId: null, venue: null, breakAfter: null, status: "CONFIRMED" as const }];
  });
  const ids = [...others.filter((p) => !isBusyId(p.id)).map((p) => p.id), ...(slot.id ? [slot.id] : [])];
  const journeys = await prisma.journey.findMany({
    where: {
      executiveId: executive.id,
      status: { not: "CANCELLED" },
      ...journeyWhere(viewer),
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
