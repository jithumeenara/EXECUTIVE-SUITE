import { describe, expect, it } from "vitest";
import { analyseDay, FAR_ROAD_MIN, gapKey, withEntry, type PlanJourney, type PlanProgramme } from "@/lib/conflicts";
import { clashesOf } from "@/lib/day-clash";
import { delaysOf, type DelayStop } from "@/lib/delay";
import { roadKey, sameRoad } from "@/lib/trip-rules";
import { timeOn } from "@/lib/when-words";
import type { TravelEstimate } from "@/lib/travel-estimate";

// Faults of the time check found with the owner on 26 Dec 2026 (docs/rebuild/UPDATE8.md, A).
const at = (s: string) => new Date(`${s.length > 5 ? s : `2026-12-28T${s}`}:00+05:30`);
const p = (id: string, from: string, to: string, more: Partial<PlanProgramme> = {}): PlanProgramme => ({ id, title: id, start: at(from), officialEnd: at(to), expectedEnd: null, venueId: id, venueName: id, status: "PLANNED", ...more });
const road = (minutes: number, source = "google") => ({ minutes, source, detail: "", roadKm: 1 }) as unknown as TravelEstimate;

describe("1. a time on another day says its date", () => {
  it("only then", () => {
    expect(timeOn(at("2026-12-26T11:20"), "2026-12-28")).toBe("26/12, 11:20 AM");
    expect(timeOn(at("09:00"), "2026-12-28")).toBe("9:00 AM");
  });
});

describe("2. the first programme of a day", () => {
  const last = p("kochi", "2026-12-27T17:00", "2026-12-27T18:00");
  const first = p("kannur", "05:00", "06:00");
  it("cannot be reached from the last one of the day before", () => {
    const day = withEntry(analyseDay([first], [], 15), last, [], 15, road(700));
    expect(day.issues.some((i) => i.kind === "IMPOSSIBLE_TRAVEL" && i.severity === "critical")).toBe(true);
    expect(clashesOf(day).get("kannur")).toMatchObject({ fromId: "kochi", late: 40 });
    // It is no part of the day itself.
    expect(day.programmes.map((x) => x.id)).toEqual(["kannur"]);
    expect(day.gaps).toEqual([]);
  });
  it("is fine when there is time, or when the way is not known", () => {
    expect(clashesOf(withEntry(analyseDay([first], [], 15), last, [], 15, road(300))).size).toBe(0);
    expect(clashesOf(withEntry(analyseDay([first], [], 15), last, [], 15, null)).size).toBe(0);
  });
  it("a flight in between answers it; one that comes in late does not", () => {
    const flight = (arrive: string): PlanJourney => ({ id: "f", fromProgrammeId: "kochi", toProgrammeId: "kannur", departAt: at("01:00"), arriveAt: at(arrive), travelMinutes: 120 });
    expect(clashesOf(withEntry(analyseDay([first], [], 15), last, [flight("03:00")], 15, road(2000))).size).toBe(0);
    expect(clashesOf(withEntry(analyseDay([first], [], 15), last, [flight("05:40")], 15, road(2000))).get("kannur")!.late).toBe(40);
  });
});

describe("3. far by car", () => {
  it("no time to leave from 15 hours on, and the mark says far", () => {
    expect(FAR_ROAD_MIN).toBe(900);
    const day = analyseDay([p("a", "08:00", "09:00"), p("b", "18:00", "19:00")], [], 15, { [gapKey("a", "b")]: road(2845) });
    expect(day.gaps[0]).toMatchObject({ far: true, leaveBy: null });
    expect(clashesOf(day).get("b")).toMatchObject({ far: true, leaveAt: null });
  });
  it("not when the office typed the hours itself", () => {
    const day = analyseDay([p("a", "2026-12-27T00:30", "2026-12-27T01:00"), p("b", "18:00", "19:00")], [], 15, { [gapKey("a", "b")]: road(1000, "own") });
    expect(day.gaps[0].far).toBe(false);
    expect(day.gaps[0].leaveBy).toEqual(at("01:05"));
  });
});

describe("4. a stop inside a long programme", () => {
  it("the way starts at the one that ends last", () => {
    const day = analyseDay([p("house", "11:00", "18:00"), p("stop", "13:00", "14:00"), p("next", "18:10", "19:10")], [], 15, { [gapKey("house", "stop")]: road(10), [gapKey("house", "next")]: road(120), [gapKey("stop", "next")]: road(120) });
    expect(day.gaps.find((g) => g.toId === "next")).toMatchObject({ fromId: "house", status: "conflict" });
    expect(clashesOf(day).get("next")).toMatchObject({ fromId: "house", late: 110 });
  });
});

describe("5. left early or late", () => {
  const stop = (id: string, from: string, to: string, more: Partial<DelayStop> = {}): DelayStop => ({ id, due: at(from), startsAt: at(from), endsAt: at(to), fixedEnd: false, departedAt: null, arrivedAt: null, overAt: null, minutes: 20, landing: null, ...more });
  it("leaving a long one late is felt behind a stop inside it", () => {
    const d = delaysOf([stop("house", "11:00", "18:00", { arrivedAt: at("11:00"), overAt: at("19:00"), fixedEnd: true }), stop("stop", "13:00", "14:00"), stop("next", "18:30", "19:30")]);
    expect(d.get("next")).toMatchObject({ late: 50, cause: { mark: "over", stopId: "house" } });
  });
  it("a mark of long ago does not reach over one that took place after it", () => {
    const d = delaysOf([stop("a", "08:00", "09:00", { overAt: at("09:30") }), stop("b", "12:00", "13:00"), stop("c", "13:05", "14:00")]);
    expect(d.size).toBe(0);
  });
});

describe("6. typed km belong to one road", () => {
  it("another programme before it, or another place: they do not count", () => {
    expect(sameRoad(null, roadKey("x", "A", "B"))).toBe(true);
    expect(sameRoad(roadKey("x", "A", "B"), roadKey("x", "A", "B"))).toBe(true);
    // The same road from another programme at that place.
    expect(sameRoad(roadKey("x", "A", "B"), roadKey("y", "A", "B"))).toBe(true);
    expect(sameRoad(roadKey("x", "A", "B"), roadKey("y", "C", "B"))).toBe(false);
    expect(sameRoad(roadKey(null, "H", "B"), roadKey("y", "C", "B"))).toBe(false);
    expect(sameRoad(roadKey("x", "A", "B"), roadKey("x", "A", "D"))).toBe(false);
    // Typed while a place was not known: it stays with that programme before it.
    expect(sameRoad(roadKey("x", null, null), roadKey("x", "A", "B"))).toBe(true);
    expect(sameRoad(roadKey("x", null, null), roadKey("y", "A", "B"))).toBe(false);
  });
});

describe("C. so many minutes are enough", () => {
  const est = { [gapKey("a", "b")]: road(20) };
  const a = p("a", "10:00", "11:00", { begins: at("10:00") });
  const b = p("b", "11:00", "12:00");
  it("turns it round: when to leave, how long that is there, what was counted", () => {
    expect(clashesOf(analyseDay([a, b], [], 15, est)).get("b")).toMatchObject({ leaveAt: at("10:40"), there: 40, counted: 60, ask: true });
  });
  it("counts from the later of the start and the asked time", () => {
    expect(clashesOf(analyseDay([{ ...a, start: at("09:30") }, b], [], 15, est)).get("b")).toMatchObject({ there: 40, counted: 60 });
  });
  it("is not asked without time there, for a typed end, for a private one, or far away", () => {
    const ask = (x: PlanProgramme, y: PlanProgramme, m = 20) => clashesOf(analyseDay([x, y], [], 15, { [gapKey("a", "b")]: road(m) })).get("b")!.ask;
    expect(ask(a, b, 55)).toBe(false);
    expect(ask({ ...a, fixedEnd: true }, b)).toBe(false);
    expect(ask({ ...a, kind: "private" }, b)).toBe(false);
    expect(ask(a, { ...b, kind: "private" })).toBe(false);
  });
  it("said: the mark goes, and the time to leave is the one said", () => {
    const day = analyseDay([{ ...a, officialEnd: at("10:40"), endSaid: true }, b], [], 15, est);
    expect(clashesOf(day).size).toBe(0);
    expect(day.gaps[0].leaveBy).toEqual(at("10:40"));
  });
});
