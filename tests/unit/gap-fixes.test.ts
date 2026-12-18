import { describe, expect, it } from "vitest";
import { analyseDay, gapKey, type PlanProgramme } from "@/lib/conflicts";
import { gapFixes, LONG_DRIVE_MIN } from "@/lib/gap-fixes";
import type { TravelEstimate } from "@/lib/travel-estimate";
import { parseISTDateTime } from "@/lib/time";

// TRV-01.2: ways to fix a clash, offered and never applied by themselves.
const at = (hhmm: string, day = "2026-12-14") => parseISTDateTime(`${day}T${hhmm}`)!;
const p = (id: string, start: string, end: string, venueId: string, extra: Partial<PlanProgramme> = {}): PlanProgramme => ({ id, title: id, start: at(start), officialEnd: at(end), expectedEnd: null, venueId, venueName: venueId, status: "CONFIRMED", ...extra });
const est = (minutes: number): TravelEstimate => ({ minutes, source: "distance", detail: "", roadKm: null });

function fixes(a: PlanProgramme, b: PlanProgramme, travel: number | null, buffer = 15) {
  const r = analyseDay([a, b], [], buffer, travel === null ? {} : { [gapKey(a.id, b.id)]: est(travel) });
  return gapFixes(r.gaps[0], a, b);
}

describe("ways to fix a gap that does not work", () => {
  it("moves the later programme by what is missing, rounded up to 5 minutes, keeping its length", () => {
    // 10:00 end, 11:00 start, 52 min travel + 15 buffer = 67 → 7 short → 10.
    const f = fixes(p("a", "09:00", "10:00", "v1"), p("b", "11:00", "12:30", "v2"), 52);
    const move = f.find((x) => x.kind === "move")!;
    expect(move.programmeId).toBe("b");
    expect(move.start).toEqual(at("11:10"));
    expect(move.end).toEqual(at("12:40"));
  });

  it("offers to end the earlier programme sooner by the same amount", () => {
    const f = fixes(p("a", "09:00", "10:00", "v1"), p("b", "11:00", "12:30", "v2"), 52);
    const end = f.find((x) => x.kind === "shorten")!;
    expect(end.programmeId).toBe("a");
    expect(end.start).toEqual(at("09:00"));
    expect(end.end).toEqual(at("09:50"));
  });

  it("does not offer to shorten below 15 minutes, or a programme already running over", () => {
    expect(fixes(p("a", "09:00", "09:30", "v1"), p("b", "10:00", "11:00", "v2"), 45).some((x) => x.kind === "shorten")).toBe(false);
    expect(fixes(p("a", "09:00", "10:00", "v1", { expectedEnd: at("10:20") }), p("b", "11:00", "12:00", "v2"), 50).some((x) => x.kind === "shorten")).toBe(false);
  });

  it("does not offer a move into the next day", () => {
    expect(fixes(p("a", "20:00", "22:00", "v1"), p("b", "22:30", "23:50", "v2"), 60).some((x) => x.kind === "move")).toBe(false);
  });

  it("suggests a train or flight on a long drive", () => {
    const f = fixes(p("a", "09:00", "10:00", "v1"), p("b", "13:00", "14:00", "v2"), LONG_DRIVE_MIN + 60);
    expect(f.some((x) => x.kind === "mode")).toBe(true);
    expect(fixes(p("a", "09:00", "10:00", "v1"), p("b", "11:00", "12:00", "v2"), 52).some((x) => x.kind === "mode")).toBe(false);
  });

  it("offers nothing when the gap works, and a move for an overlap with no travel time", () => {
    expect(fixes(p("a", "09:00", "10:00", "v1"), p("b", "12:00", "13:00", "v2"), 45)).toEqual([]);
    const f = fixes(p("a", "09:00", "11:30", "v1"), p("b", "11:00", "12:00", "v2"), null);
    expect(f.find((x) => x.kind === "move")!.start).toEqual(at("11:45"));
  });
});
