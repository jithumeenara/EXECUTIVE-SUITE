import { describe, expect, it } from "vitest";
import { analyseDay, journeyTravelMinutes, leaveBy, type PlanJourney, type PlanProgramme } from "@/lib/conflicts";
import { parseISTDateTime } from "@/lib/time";

const at = (hhmm: string) => parseISTDateTime(`2026-12-14T${hhmm}`)!;

function programme(id: string, title: string, start: string, end: string, venueId: string | null, extra: Partial<PlanProgramme> = {}): PlanProgramme {
  return { id, title, start: at(start), officialEnd: at(end), expectedEnd: null, venueId, venueName: venueId, status: "CONFIRMED", ...extra };
}

function journey(id: string, from: string, to: string, depart: string, arrive: string): PlanJourney {
  const departAt = at(depart);
  const arriveAt = at(arrive);
  return { id, fromProgrammeId: from, toProgrammeId: to, departAt, arriveAt, travelMinutes: (arriveAt.getTime() - departAt.getTime()) / 60000 };
}

// Kerala example from the master plan (§8): 60-minute programmes, 15-minute buffer.
const varkala = programme("p1", "Varkala programme", "09:00", "10:00", "v-varkala");
const neendakara = programme("p2", "Neendakara programme", "11:00", "12:00", "v-neendakara");
const vadakara = programme("p3", "Vadakara programme", "13:00", "14:00", "v-vadakara");

describe("analyseDay — Kerala example", () => {
  const journeys = [
    journey("j1", "p1", "p2", "10:00", "11:00"), // ~33–38 km, about 60 min by road
    journey("j2", "p2", "p3", "12:00", "21:00"), // ~320–370 km, about 9 h by road
  ];
  const result = analyseDay([vadakara, varkala, neendakara], journeys, 15);

  it("sorts programmes by start time", () => {
    expect(result.programmes.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
  });

  it("flags Varkala → Neendakara as tight (buffer lost)", () => {
    const gap = result.gaps[0];
    expect(gap.availableMinutes).toBe(60);
    expect(gap.travelMinutes).toBe(60);
    expect(gap.slackMinutes).toBe(-15);
    expect(gap.status).toBe("tight");
    expect(result.issues.some((i) => i.kind === "TIGHT_BUFFER" && i.programmeIds[1] === "p2")).toBe(true);
  });

  it("flags Neendakara → Vadakara as impossible", () => {
    const gap = result.gaps[1];
    expect(gap.status).toBe("conflict");
    const issue = result.issues.find((i) => i.kind === "IMPOSSIBLE_TRAVEL");
    expect(issue?.severity).toBe("critical");
    expect(issue?.programmeIds).toEqual(["p2", "p3"]);
  });

  it("suggests the latest departure time", () => {
    // 11:00 start − 60 min travel − 15 min buffer = 09:45
    expect(result.gaps[0].latestDeparture?.toISOString()).toBe(at("09:45").toISOString());
  });
});

describe("analyseDay — other rules", () => {
  it("uses the expected end when a programme runs over", () => {
    const longVarkala = { ...varkala, expectedEnd: at("10:30") };
    const r = analyseDay([longVarkala, neendakara], [journey("j1", "p1", "p2", "10:30", "11:30")], 15);
    expect(r.gaps[0].availableMinutes).toBe(30);
    expect(r.gaps[0].status).toBe("conflict");
    expect(r.issues.some((i) => i.kind === "IMPOSSIBLE_TRAVEL")).toBe(true);
  });

  it("detects overlapping programmes", () => {
    const a = programme("a", "A", "09:00", "11:00", "v1");
    const b = programme("b", "B", "10:30", "11:30", "v1");
    const r = analyseDay([a, b], [], 15);
    expect(r.issues[0].kind).toBe("OVERLAP");
    expect(r.gaps[0].status).toBe("conflict");
  });

  it("warns when there is no travel plan between different venues", () => {
    const r = analyseDay([varkala, neendakara], [], 15);
    expect(r.gaps[0].status).toBe("unknown");
    expect(r.issues.map((i) => i.kind)).toContain("NO_TRAVEL_PLAN");
  });

  it("needs no travel at the same venue", () => {
    const a = programme("a", "A", "09:00", "10:00", "v1");
    const b = programme("b", "B", "10:30", "11:00", "v1");
    const r = analyseDay([a, b], [], 15);
    expect(r.gaps[0]).toMatchObject({ travelMinutes: 0, slackMinutes: 15, status: "ok" });
    expect(r.issues).toHaveLength(0);
  });

  it("warns about a missing venue", () => {
    const r = analyseDay([programme("a", "A", "09:00", "10:00", null)], [], 15);
    expect(r.issues[0].kind).toBe("MISSING_VENUE");
  });

  it("ignores cancelled and postponed programmes", () => {
    const cancelled = { ...neendakara, status: "CANCELLED" as const };
    const r = analyseDay([varkala, cancelled, programme("x", "X", "15:00", "16:00", "v-varkala")], [], 15);
    expect(r.programmes.map((p) => p.id)).toEqual(["p1", "x"]);
    expect(r.criticalCount).toBe(0);
  });

  it("flags a journey that arrives after the programme start", () => {
    const r = analyseDay([varkala, neendakara], [journey("j", "p1", "p2", "10:00", "10:40")], 15);
    expect(r.gaps[0].status).toBe("ok");
    const late = analyseDay([varkala, { ...neendakara, start: at("11:00") }], [{ ...journey("j", "p1", "p2", "10:00", "10:40"), arriveAt: at("11:10") }], 15);
    expect(late.issues.some((i) => i.kind === "LATE_ARRIVAL" && i.severity === "critical")).toBe(true);
  });
});

// A trip that is not the one between two neighbours: to the first programme, home after the last, or on its own.
describe("analyseDay — trips outside the gaps", () => {
  const trip = (from: string | null, to: string | null, depart: string, arrive: string): PlanJourney => ({ ...journey("t", "", "", depart, arrive), fromProgrammeId: from, toProgrammeId: to });
  const found = (programmes: PlanProgramme[], ...trips: PlanJourney[]) => analyseDay(programmes, trips, 15).issues.map((i) => `${i.kind} ${i.severity} ${i.programmeIds.join()}`);

  it("says when the trip to the first programme arrives after it starts, or eats the buffer", () => {
    expect(found([varkala], trip(null, "p1", "08:00", "09:45"))).toEqual(["LATE_ARRIVAL critical p1"]);
    expect(found([varkala], trip(null, "p1", "08:00", "08:50"))).toEqual(["LATE_ARRIVAL warning p1"]);
    expect(found([varkala], trip(null, "p1", "08:00", "08:45"))).toEqual([]);
  });

  it("says when the trip home leaves before the last programme ends, also when it runs over", () => {
    expect(found([varkala], trip("p1", null, "09:50", "12:00"))).toEqual(["EARLY_DEPARTURE warning p1"]);
    expect(found([varkala], trip("p1", null, "10:00", "12:00"))).toEqual([]);
    expect(found([{ ...varkala, expectedEnd: at("10:30") }], trip("p1", null, "10:00", "12:00"))).toEqual(["EARLY_DEPARTURE warning p1"]);
  });

  it("warns about a trip with no link that goes on during a programme, without blocking", () => {
    expect(found([varkala], trip(null, null, "08:30", "09:30"))).toEqual(["LATE_ARRIVAL warning p1"]);
    expect(found([varkala], trip(null, null, "09:30", "11:00"))).toEqual(["EARLY_DEPARTURE warning p1"]);
    expect(found([varkala], trip(null, null, "07:00", "09:00"), trip(null, null, "10:00", "11:00"))).toEqual([]);
  });

  it("counts a trip between two neighbours once, and leaves cancelled programmes alone", () => {
    expect(found([varkala, neendakara], journey("j", "p1", "p2", "10:00", "10:40"))).toEqual([]);
    expect(found([{ ...varkala, status: "CANCELLED" }], trip(null, "p1", "08:00", "09:45"))).toEqual([]);
  });
});

describe("journeyTravelMinutes", () => {
  it("spans first departure to last arrival of the segments", () => {
    expect(
      journeyTravelMinutes({
        plannedDeparture: at("08:00"),
        plannedArrival: at("08:30"),
        segments: [
          { departAt: at("10:00"), arriveAt: at("10:40") },
          { departAt: at("10:50"), arriveAt: at("11:30") },
        ],
      }),
    ).toBe(90);
  });

  it("falls back to planned times without segments", () => {
    expect(journeyTravelMinutes({ plannedDeparture: at("08:00"), plannedArrival: at("08:45") })).toBe(45);
  });
});

describe("analyseDay — a long programme over several short ones", () => {
  it("reports every programme that starts before the long one ends, not only the next", () => {
    const long = programme("long", "Long", "09:00", "13:00", "v1");
    const short = programme("short", "Short", "10:00", "11:00", "v1");
    const inside = programme("inside", "Inside", "11:30", "12:00", "v1");
    const after = programme("after", "After", "13:30", "14:00", "v1");
    const r = analyseDay([long, short, inside, after], [], 15);
    expect(r.issues.filter((i) => i.kind === "OVERLAP").map((i) => i.programmeIds)).toEqual([["long", "short"], ["long", "inside"]]);
  });
});

describe("analyseDay — delay propagation", () => {
  // 09:00–10:00 Varkala, 11:00–12:00 Neendakara (60 min away), 13:00–14:00 Neendakara (same venue).
  const a = programme("a", "Varkala programme", "09:00", "10:00", "v-varkala");
  const b = programme("b", "Neendakara programme", "11:00", "12:00", "v-neendakara");
  const c = programme("c", "Harbour meeting", "12:15", "13:00", "v-neendakara");
  const journeys = [journey("j1", "a", "b", "10:00", "11:00")];

  it("everything on time when nothing runs over", () => {
    const r = analyseDay([a, b, c], journeys, 15);
    expect(Object.values(r.forecast).map((f) => f.lateMinutes)).toEqual([0, 0, 0]);
    expect(r.issues.some((i) => i.kind === "KNOCK_ON_DELAY")).toBe(false);
  });

  it("+30 min at the first stop makes the next ones late, without touching official times", () => {
    const running = { ...a, expectedEnd: at("10:30") };
    const r = analyseDay([running, b, c], journeys, 15);
    expect(r.forecast.b.lateMinutes).toBe(30);
    expect(r.forecast.b.start).toEqual(at("11:30"));
    expect(r.forecast.b.end).toEqual(at("12:30"));
    expect(r.forecast.b.causeId).toBe("a");
    // c starts at 12:15 at the same venue: b now ends 12:30, so c is 15 min late, caused by a.
    expect(r.forecast.c.lateMinutes).toBe(15);
    expect(r.forecast.c.causeId).toBe("a");
    const knockOn = r.issues.find((i) => i.kind === "KNOCK_ON_DELAY");
    expect(knockOn?.programmeIds).toEqual(["a", "c"]);
    expect(knockOn?.message).toContain("about 15 min late");
    expect(knockOn?.severity).toBe("warning");
    // Official times are inputs only.
    expect(running.start).toEqual(at("09:00"));
    expect(c.start).toEqual(at("12:15"));
  });

  it("a delay is absorbed when there is enough spare time", () => {
    const running = { ...a, expectedEnd: at("10:30") };
    const later = programme("d", "Evening event", "15:00", "16:00", "v-neendakara");
    const r = analyseDay([running, b, later], journeys, 15);
    expect(r.forecast.b.lateMinutes).toBe(30);
    expect(r.forecast.d.lateMinutes).toBe(0);
    expect(r.forecast.d.causeId).toBeNull();
  });

  it("unknown travel is not guessed: only overlaps are carried", () => {
    const x = programme("x", "First", "09:00", "10:00", "v-1", { expectedEnd: at("10:20") });
    const y = programme("y", "Second", "10:10", "11:00", "v-2");
    const r = analyseDay([x, y], [], 15);
    expect(r.forecast.y.lateMinutes).toBe(10);
  });
  it("a programme already under way or done is not forecast late", () => {
    const running = { ...a, expectedEnd: at("10:30"), status: "COMPLETED" as const };
    const done = { ...b, status: "COMPLETED" as const };
    const r = analyseDay([running, done, c], journeys, 15);
    expect(r.forecast.b.lateMinutes).toBe(0);
    expect(r.issues.some((i) => i.kind === "KNOCK_ON_DELAY")).toBe(false);
  });
});

describe("leaveBy", () => {
  const gap = (status: "ok" | "tight" | "conflict", latest: string | null, travel: number | null = 60) => ({ status, travelMinutes: travel, latestDeparture: latest ? at(latest) : null });
  it("takes the earlier of the planned departure and the buffer-keeping estimate", () => {
    expect(leaveBy(at("10:00"), gap("tight", "09:45"))).toEqual(at("09:45"));
    expect(leaveBy(at("09:30"), gap("ok", "09:45"))).toEqual(at("09:30"));
  });
  it("uses whichever is known", () => {
    expect(leaveBy(null, gap("ok", "09:45"))).toEqual(at("09:45"));
    expect(leaveBy(at("10:00"), undefined)).toEqual(at("10:00"));
    expect(leaveBy(undefined, undefined)).toBeNull();
    expect(leaveBy(null, gap("ok", "09:45", 0))).toBeNull(); // same venue: no leaving
  });
  it("ignores the estimate on a clash (it would fall before the earlier programme ends)", () => {
    expect(leaveBy(at("12:00"), gap("conflict", "07:30"))).toEqual(at("12:00"));
    expect(leaveBy(null, gap("conflict", "07:30"))).toBeNull();
  });
});
