import { describe, expect, it } from "vitest";
import { progressAt, spanOf, type Span } from "@/lib/day-progress";
import { checkProgramme } from "@/lib/programme-rules";

const day: Span[] = [[100, 200], [300, 400], [350, 380], [600, 700]];

describe("how far the day has come", () => {
  it("before, on, between and after", () => {
    expect(progressAt([], 5)).toEqual({ at: "before" });
    expect(progressAt(day, 99)).toEqual({ at: "before" });
    expect(progressAt(day, 100)).toEqual({ at: "on", index: 0 });
    expect(progressAt(day, 250)).toEqual({ at: "between", index: 0, part: 0.5 });
    expect(progressAt(day, 360)).toEqual({ at: "on", index: 2 });
    expect(progressAt(day, 700)).toEqual({ at: "after" });
  });

  it("two that follow at once leave no gap", () => {
    expect(progressAt([[100, 200], [200, 300]], 200)).toEqual({ at: "on", index: 1 });
  });

  it("what was marked counts before the schedule", () => {
    const d = (m: number) => new Date(m * 60_000);
    const p = { startsAt: d(60), reachAt: d(50), endsAt: d(120) };
    expect(spanOf(p)).toEqual([50 * 60_000, 120 * 60_000]);
    expect(spanOf({ ...p, overAt: d(80), trip: { arrivedAt: d(45) } })).toEqual([45 * 60_000, 80 * 60_000]);
    // "Left" said before it began never makes a time that runs backwards.
    expect(spanOf({ ...p, overAt: d(40) })).toEqual([50 * 60_000, 50 * 60_000]);
  });
});

describe("a sitting has an end; nothing else has", () => {
  const typed = { kind: "assembly", title: "Assembly", date: "2027-01-20", start: "09:00", until: "13:30", quiet: "1", reach: "08:00" };
  it("takes the end and the messages choice", () => {
    const c = checkProgramme(typed);
    expect(c.ok && c.value).toMatchObject({ until: "13:30", quiet: true, reach: null });
    expect(c.ok && c.value.endsAt.toISOString()).toBe("2027-01-20T08:00:00.000Z");
  });
  it("refuses no end, or one before the start", () => {
    expect(checkProgramme({ ...typed, until: "" })).toMatchObject({ ok: false, say: "timeMissing", fields: ["until"] });
    expect(checkProgramme({ ...typed, until: "09:00" })).toMatchObject({ ok: false, say: "endFirst" });
  });
  it("another type never keeps them, whatever is sent", () => {
    const c = checkProgramme({ ...typed, kind: "official" });
    expect(c.ok && c.value).toMatchObject({ until: null, quiet: false, reach: "08:00" });
  });
});
