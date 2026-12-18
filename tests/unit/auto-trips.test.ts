import { describe, expect, it } from "vitest";
import { analyseDay, gapKey, type PlanJourney, type PlanProgramme } from "@/lib/conflicts";
import { tripDrafts } from "@/lib/auto-trips";
import type { TravelEstimate } from "@/lib/travel-estimate";
import { parseISTDateTime } from "@/lib/time";

// TRV-01.F1: planned trips made for the gaps of a day that have none, from the known travel time.
const at = (hhmm: string) => parseISTDateTime(`2026-12-14T${hhmm}`)!;
const p = (id: string, start: string, end: string, venueId: string | null, extra: Partial<PlanProgramme> = {}): PlanProgramme => ({
  id,
  title: `P ${id}`,
  start: at(start),
  officialEnd: at(end),
  expectedEnd: null,
  venueId,
  venueName: venueId ? `Place ${venueId}` : null,
  status: "CONFIRMED",
  ...extra,
});
const est = (minutes: number, roadKm: number | null = null, source: TravelEstimate["source"] = "distance"): TravelEstimate => ({ minutes, source, detail: "", roadKm });

function drafts(ps: PlanProgramme[], estimates: Record<string, TravelEstimate>, journeys: PlanJourney[] = []) {
  const a = analyseDay(ps, journeys, 15, estimates);
  return tripDrafts(a.programmes, a.gaps, estimates);
}

describe("trips made for the gaps of a day", () => {
  it("leaves when the earlier programme ends, after its tea break, and takes the known travel time", () => {
    const r = drafts([p("a", "09:00", "10:00", "v1", { breakAfterMinutes: 15 }), p("b", "12:00", "13:00", "v2")], { [gapKey("a", "b")]: est(45, 30) });
    expect(r.drafts).toHaveLength(1);
    const d = r.drafts[0];
    expect([d.fromId, d.toId, d.origin, d.destination]).toEqual(["a", "b", "Place v1", "Place v2"]);
    expect(d.depart).toEqual(at("10:15"));
    expect(d.arrive).toEqual(at("11:00"));
    expect(d.km).toBe(30);
    expect(r.unknown).toBe(0);
  });

  it("counts from the expected end when a programme runs over", () => {
    const r = drafts([p("a", "09:00", "10:00", "v1", { expectedEnd: at("10:30") }), p("b", "12:00", "13:00", "v2")], { [gapKey("a", "b")]: est(40) });
    expect(r.drafts[0].depart).toEqual(at("10:30"));
    expect(r.drafts[0].arrive).toEqual(at("11:10"));
  });

  it("makes none where a trip is planned, or the place is the same", () => {
    const j: PlanJourney = { id: "j", fromProgrammeId: "a", toProgrammeId: "b", departAt: at("10:00"), arriveAt: at("11:00"), travelMinutes: 60 };
    expect(drafts([p("a", "09:00", "10:00", "v1"), p("b", "12:00", "13:00", "v2")], { [gapKey("a", "b")]: est(45) }, [j]).drafts).toHaveLength(0);
    expect(drafts([p("a", "09:00", "10:00", "v1"), p("b", "12:00", "13:00", "v1")], {}).drafts).toHaveLength(0);
  });

  it("counts a gap with no place or no travel time as unknown, and makes nothing for it", () => {
    const r = drafts([p("a", "09:00", "10:00", "v1"), p("b", "12:00", "13:00", null), p("c", "15:00", "16:00", "v3"), p("d", "18:00", "19:00", "v4")], {});
    expect(r.drafts).toHaveLength(0);
    expect(r.unknown).toBe(3);
  });

  it("leaves drafts out", () => {
    const r = drafts([p("a", "09:00", "10:00", "v1"), p("b", "12:00", "13:00", "v2", { status: "DRAFT" })], { [gapKey("a", "b")]: est(45) });
    expect(r.drafts).toHaveLength(0);
    expect(r.unknown).toBe(0);
  });

  it("makes one for a pair that overlaps too: the clash is shown, the trip is still needed", () => {
    const r = drafts([p("a", "09:00", "11:30", "v1"), p("b", "11:00", "12:00", "v2")], { [gapKey("a", "b")]: est(30) });
    expect(r.drafts).toHaveLength(1);
    expect(r.drafts[0].depart).toEqual(at("11:30"));
  });

  it("uses the office's own km when it has no road length", () => {
    const own: TravelEstimate = { minutes: 50, source: "own", detail: "", roadKm: null, own: { distanceKm: 33, minutes: 50 } };
    expect(drafts([p("a", "09:00", "10:00", "v1"), p("b", "12:00", "13:00", "v2")], { [gapKey("a", "b")]: own }).drafts[0].km).toBe(33);
  });
});
