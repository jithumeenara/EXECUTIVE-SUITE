// Planned trips for the gaps of a day that have none (pure). The office taps once and gets one car trip
// per gap: from the end of the earlier programme (after its tea break) for the known travel time. Nothing
// else changes: programmes keep their times, and the trips can be edited or removed like any other.
import { effectiveEnd, gapKey, type Gap, type PlanProgramme } from "./conflicts";
import type { TravelEstimate } from "./travel-estimate";

const MS_MIN = 60_000;

export interface TripDraft {
  fromId: string;
  toId: string;
  origin: string;
  destination: string;
  depart: Date;
  arrive: Date;
  minutes: number;
  km: number | null;
}

/** Drafts for every gap that needs one; `unknown` counts the gaps where a place or the travel time is missing. */
export function tripDrafts(programmes: PlanProgramme[], gaps: Gap[], estimates: Record<string, TravelEstimate>): { drafts: TripDraft[]; unknown: number } {
  const byId = new Map(programmes.map((p) => [p.id, p]));
  const drafts: TripDraft[] = [];
  let unknown = 0;
  for (const g of gaps) {
    const a = byId.get(g.fromId);
    const b = byId.get(g.toId);
    if (!a || !b || g.journeyId || a.status === "DRAFT" || b.status === "DRAFT") continue;
    if (a.venueId && a.venueId === b.venueId) continue;
    const e = estimates[gapKey(a.id, b.id)];
    if (!a.venueId || !b.venueId || !a.venueName || !b.venueName || !e) {
      unknown++;
      continue;
    }
    const depart = new Date(effectiveEnd(a).getTime() + (a.breakAfterMinutes ?? 0) * MS_MIN);
    drafts.push({
      fromId: a.id,
      toId: b.id,
      origin: a.venueName,
      destination: b.venueName,
      depart,
      arrive: new Date(depart.getTime() + e.minutes * MS_MIN),
      minutes: e.minutes,
      km: e.roadKm ?? e.own?.distanceKm ?? null,
    });
  }
  return { drafts, unknown };
}
