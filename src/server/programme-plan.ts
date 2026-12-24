import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/locale";
import { analyseDay, gapKey, type DayAnalysis, type PlanJourney, type PlanProgramme } from "@/lib/conflicts";
import { legJourneys } from "@/lib/trip-rules";
import { issueText } from "@/lib/issue-text";
import { planStatus } from "@/lib/programme-rules";
import { istDateKey, istDayRange } from "@/lib/time";
import { estimateTravel, type TravelEstimate } from "@/lib/travel-estimate";

// The clash check of one IST day (src/lib/conflicts.ts). Travel between two places on the map is
// an estimate by road; without a position the gap is "not known", never "fine". The check only
// reports: nothing is moved.

type Db = Prisma.TransactionClient;

/** Minutes kept free before a programme, on top of the travel. */
export const BUFFER_MIN = 15;

export interface Candidate {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  placeId: string | null;
}

interface Row {
  id: string;
  title: string;
  startsAt: Date;
  endsAt: Date;
  status: string;
  placeId: string | null;
  place: { name: string; latitude: number | null; longitude: number | null } | null;
  /** The office's own km and minutes for the trip to it (they win over the estimate). */
  trip?: { ownKm: number | null; ownMinutes: number | null; legs?: { mode: string; departsAt: Date; arrivesAt: Date }[] } | null;
}

const point = (r: Row) => (r.place && r.place.latitude !== null && r.place.longitude !== null ? { latitude: r.place.latitude, longitude: r.place.longitude } : null);

/** The programmes on the schedule that touch this IST day (invitations still open or declined are left out). */
async function dayRows(db: Db, dateKey: string, without?: string): Promise<Row[]> {
  const { start, end } = istDayRange(dateKey);
  return db.programme.findMany({
    where: {
      startsAt: { lt: end },
      endsAt: { gt: start },
      OR: [{ invitation: null }, { invitation: "accepted" }],
      ...(without ? { id: { not: without } } : {}),
    },
    select: {
      id: true,
      title: true,
      startsAt: true,
      endsAt: true,
      status: true,
      placeId: true,
      place: { select: { name: true, latitude: true, longitude: true } },
      trip: { select: { ownKm: true, ownMinutes: true, legs: { select: { mode: true, departsAt: true, arrivesAt: true } } } },
    },
    orderBy: { startsAt: "asc" },
  });
}

function analyse(rows: Row[]): DayAnalysis {
  const sorted = [...rows].sort((a, b) => a.startsAt.getTime() - b.startsAt.getTime());
  const plan: PlanProgramme[] = sorted.map((r) => ({
    id: r.id,
    title: r.title,
    start: r.startsAt,
    officialEnd: r.endsAt,
    expectedEnd: null,
    venueId: r.placeId,
    venueName: r.place?.name ?? null,
    status: planStatus(r.status),
  }));
  const estimates: Record<string, TravelEstimate> = {};
  const live = sorted.filter((r) => r.status !== "cancelled" && r.status !== "postponed" && r.status !== "missed");
  for (let i = 1; i < live.length; i++) {
    const a = live[i - 1];
    const b = live[i];
    const own = b.trip && (b.trip.ownKm !== null || b.trip.ownMinutes !== null) ? { distanceKm: b.trip.ownKm, minutes: b.trip.ownMinutes } : null;
    const e = estimateTravel({ from: point(a), to: point(b), own });
    if (e) estimates[gapKey(a.id, b.id)] = e;
  }
  // Flight and train legs are planned journeys: their own times count, not an estimate.
  const journeys: PlanJourney[] = [];
  for (let i = 0; i < live.length; i++) {
    const r = live[i];
    if (r.trip?.legs?.length) journeys.push(...legJourneys(r, i > 0 ? live[i - 1].id : null, r.trip.legs));
  }
  return analyseDay(plan, journeys, BUFFER_MIN, estimates);
}

/** The day as it stands. */
export async function dayAnalysis(db: Db, dateKey: string): Promise<DayAnalysis> {
  return analyse(await dayRows(db, dateKey));
}

/** Clashes a new or changed programme would make, as one-line titles in the person's language. */
export async function clashLines(db: Db, c: Candidate, locale: Locale): Promise<string[]> {
  const rows = await dayRows(db, istDateKey(c.startsAt), c.id);
  const place = c.placeId ? await db.place.findUnique({ where: { id: c.placeId }, select: { name: true, latitude: true, longitude: true } }) : null;
  const trip = await db.trip.findUnique({ where: { programmeId: c.id }, select: { ownKm: true, ownMinutes: true, legs: { select: { mode: true, departsAt: true, arrivesAt: true } } } });
  rows.push({ id: c.id, title: c.title, startsAt: c.startsAt, endsAt: c.endsAt, status: "planned", placeId: c.placeId, place, trip });
  const day = analyse(rows);
  const lines = day.issues.filter((i) => i.severity === "critical" && i.programmeIds.includes(c.id)).map((i) => issueText(i, locale).title);
  return [...new Set(lines)];
}

/** For an invitation still to decide: the titles it would clash with (shown on its card). */
export async function clashTitles(db: Db, c: Candidate): Promise<string[]> {
  const rows = await dayRows(db, istDateKey(c.startsAt), c.id);
  const place = c.placeId ? await db.place.findUnique({ where: { id: c.placeId }, select: { name: true, latitude: true, longitude: true } }) : null;
  const trip = await db.trip.findUnique({ where: { programmeId: c.id }, select: { ownKm: true, ownMinutes: true, legs: { select: { mode: true, departsAt: true, arrivesAt: true } } } });
  rows.push({ id: c.id, title: c.title, startsAt: c.startsAt, endsAt: c.endsAt, status: "planned", placeId: c.placeId, place, trip });
  const day = analyse(rows);
  const others = new Set<string>();
  for (const i of day.issues) if (i.severity === "critical" && i.programmeIds.includes(c.id)) for (const id of i.programmeIds) if (id !== c.id) others.add(id);
  return rows.filter((r) => others.has(r.id)).map((r) => r.title);
}
