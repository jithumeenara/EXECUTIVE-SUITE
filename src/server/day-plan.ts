import "server-only";
import { prisma } from "@/lib/db";
import { analyseDay, journeyTravelMinutes, type PlanJourney, type PlanProgramme } from "@/lib/conflicts";
import { istDayRange } from "@/lib/time";

/** Everything needed to show one executive's day: programmes, journeys and the conflict analysis. */
export async function getDayPlan(executive: { id: string; defaultBufferMinutes: number }, dateKey: string) {
  const { start, end } = istDayRange(dateKey);

  const programmes = await prisma.programme.findMany({
    where: { executiveId: executive.id, officialStart: { gte: start, lt: end } },
    include: { venue: true },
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
  }));

  const planJourneys: PlanJourney[] = journeys.map((j) => {
    const first = j.segments[0];
    const last = j.segments[j.segments.length - 1];
    return {
      id: j.id,
      fromProgrammeId: j.fromProgrammeId,
      toProgrammeId: j.toProgrammeId,
      departAt: first?.departAt ?? j.plannedDeparture,
      arriveAt: last?.arriveAt ?? j.plannedArrival,
      travelMinutes: journeyTravelMinutes(j),
    };
  });

  const analysis = analyseDay(planProgrammes, planJourneys, executive.defaultBufferMinutes);
  return { programmes, journeys, analysis, planJourneys };
}

export type DayPlan = Awaited<ReturnType<typeof getDayPlan>>;
