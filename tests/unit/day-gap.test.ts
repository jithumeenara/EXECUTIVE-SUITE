import { describe, expect, it } from "vitest";
import { analyseDay, gapKey, type PlanProgramme } from "@/lib/conflicts";
import { placePair, readBreak, readRoute, shorterThanMap } from "@/lib/day-gap";
import { oneLine } from "@/lib/schedule-alerts";
import { issueText } from "@/lib/issue-text";
import { estimateTravel } from "@/lib/travel-estimate";
import { formatTime, parseISTDateTime } from "@/lib/time";

const at = (t: string) => parseISTDateTime(`2026-12-28T${t}`)!;
const p = (id: string, start: string, end: string, venueId: string | null, extra: Partial<PlanProgramme> = {}): PlanProgramme => ({ id, title: id, start: at(start), officialEnd: at(end), expectedEnd: null, venueId, venueName: venueId, status: "PLANNED", ...extra });

describe("the typed road", () => {
  it("takes km, a time, or both; empty goes back to the estimate", () => {
    expect(readRoute("54", "", "")).toEqual({ route: { distanceKm: 54, minutes: null } });
    expect(readRoute("12,5", "", "40")).toEqual({ route: { distanceKm: 12.5, minutes: 40 } });
    expect(readRoute("", "2", "30")).toEqual({ route: { distanceKm: null, minutes: 150 } });
    expect(readRoute(" ", "", "")).toEqual({ route: null });
  });
  it("refuses what cannot be right", () => {
    for (const km of ["0", "-5", "abc", "5001", "1e3"]) expect(readRoute(km, "", ""), km).toEqual({ wrong: "km" });
    for (const [h, m] of [["0", "0"], ["", "-5"], ["", "2881"], ["1.5", ""], ["", "x"]]) expect(readRoute("", h, m), `${h}:${m}`).toEqual({ wrong: "time" });
    expect(readRoute("100", "", "5")).toEqual({ wrong: "speed" });
  });
  it("sees a figure that the map shows to be impossible (Thiruvananthapuram to Kozhikode)", () => {
    const tvm = { latitude: 8.5241, longitude: 76.9366 };
    const clt = { latitude: 11.2588, longitude: 75.7804 };
    expect(shorterThanMap({ distanceKm: null, minutes: 1 }, tvm, clt)).toBe(true); // 1 typed under Minutes, not Hours
    expect(shorterThanMap({ distanceKm: 4, minutes: null }, tvm, clt)).toBe(true);
    expect(shorterThanMap({ distanceKm: 380, minutes: 60 }, tvm, clt)).toBe(true);
    expect(shorterThanMap({ distanceKm: 380, minutes: 540 }, tvm, clt)).toBe(false);
    expect(shorterThanMap({ distanceKm: 4, minutes: null }, tvm, null)).toBe(false); // no pin: cannot be said
    expect(shorterThanMap({ distanceKm: 0.5, minutes: 3 }, tvm, { latitude: 8.53, longitude: 76.94 })).toBe(false); // next door, rough pins
  });
  it("a Malayalam place keeps its joiners; line breaks and direction marks go", () => {
    expect(oneLine("അവന്\u200d\nവീട്\u202e")).toBe("അവന്\u200d വീട്");
  });
  it("knows only the offered breaks, and one pair for both directions", () => {
    expect([readBreak(""), readBreak("0"), readBreak("20"), readBreak("21"), readBreak("-20"), readBreak("x")]).toEqual([0, 0, 20, null, null, null]);
    expect(placePair("B2", "a1")).toEqual(["a1", "b2"]);
    expect(placePair("a1", "b2")).toEqual(["a1", "b2"]);
  });
});

describe("the PA's own travel time", () => {
  const here = { latitude: 8.73, longitude: 76.71 };
  const there = { latitude: 8.89, longitude: 76.61 };
  it("wins over earlier trips and the distance", () => {
    expect(estimateTravel({ from: here, to: there, actualMinutes: [70], own: { distanceKm: 31, minutes: 52 } })).toMatchObject({ source: "own", minutes: 52 });
    expect(estimateTravel({ from: null, to: null, own: { distanceKm: 60, minutes: null } })).toMatchObject({ source: "own", minutes: 90 });
  });
  it("is not called an estimate, and enough time gives no alert", () => {
    const own = estimateTravel({ from: null, to: null, own: { distanceKm: null, minutes: 60 } })!;
    const fine = analyseDay([p("a", "09:00", "10:00", "v1"), p("b", "12:00", "13:00", "v2")], [], 15, { [gapKey("a", "b")]: own });
    expect(fine.issues).toEqual([]);
    expect(fine.gaps[0]).toMatchObject({ status: "ok", travelMinutes: 60 });
    const late = analyseDay([p("a", "09:00", "10:00", "v1"), p("b", "10:30", "13:00", "v2")], [], 15, { [gapKey("a", "b")]: own });
    expect(late.issues[0].kind).toBe("IMPOSSIBLE_TRAVEL");
    expect(late.issues[0].message).not.toMatch(/about 1 h|estimate/);
    expect(late.issues[0].facts.estimate).toBe(false);
  });
});

describe("a tea break", () => {
  const own = (minutes: number) => ({ [gapKey("a", "b")]: estimateTravel({ from: null, to: null, own: { distanceKm: null, minutes } })! });
  const day = (tea: number | null, start = "12:00") => [p("a", "09:00", "10:00", "v1", { breakAfterMinutes: tea }), p("b", start, "13:00", "v2")];
  it("is added to the travel: leave earlier, then little time, then a clash", () => {
    expect(formatTime(analyseDay(day(null), [], 15, own(60)).gaps[0].leaveBy!)).toBe("10:45");
    const tea = analyseDay(day(30), [], 15, own(60)).gaps[0];
    expect([formatTime(tea.leaveBy!), tea.status, tea.breakMinutes, tea.travelMinutes]).toEqual(["10:15", "ok", 30, 60]);
    expect(analyseDay(day(60), [], 15, own(60)).gaps[0].status).toBe("tight");
    const clash = analyseDay(day(60, "11:30"), [], 15, own(60));
    expect(clash.gaps[0].status).toBe("conflict");
    expect(clash.issues[0]).toMatchObject({ kind: "IMPOSSIBLE_TRAVEL", facts: { late: 30, brk: 60 } });
    expect(issueText(clash.issues[0], "en").detail).toContain("tea break 1 h");
    expect(issueText(clash.issues[0], "ml").detail).toContain("ചായസമയം 1 മണിക്കൂർ");
    expect(formatTime(clash.forecast.b.start)).toBe("12:00"); // expected; the official time stays
    expect(clash.programmes[1].start).toEqual(at("11:30"));
  });
  it("is named when it alone makes the next one late", () => {
    const r = analyseDay([p("a", "09:00", "10:00", "v1", { breakAfterMinutes: 60 }), p("b", "10:30", "11:00", null)], [], 15);
    const late = r.issues.find((i) => i.kind === "KNOCK_ON_DELAY")!;
    expect(issueText(late, "en").detail).toContain("tea break");
    expect(issueText(late, "ml").detail).toContain("ചായസമയ");
  });
  it("counts at the same place too", () => {
    const r = analyseDay([p("a", "09:00", "10:00", "v1", { breakAfterMinutes: 30 }), p("b", "10:20", "11:00", "v1")], [], 15);
    expect(r.gaps[0].status).toBe("conflict");
    expect(issueText(r.issues[0], "en").detail).toContain("The tea break takes 30 min");
    expect(r.issues[0].message).not.toContain("0 min plus");
  });
});
