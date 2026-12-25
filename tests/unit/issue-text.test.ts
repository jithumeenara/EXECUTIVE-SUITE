import { describe, expect, it } from "vitest";
import { analyseDay, type PlanJourney, type PlanProgramme } from "@/lib/conflicts";
import { durationText, issueText } from "@/lib/issue-text";

const at = (hhmm: string) => new Date(`2026-12-11T${hhmm}:00+05:30`);
const prog = (id: string, title: string, start: string, end: string, venueId: string): PlanProgramme => ({
  id, title, start: at(start), officialEnd: at(end), expectedEnd: null, venueId, venueName: venueId, status: "CONFIRMED",
});

// The demo day: Varkala 09–10, Neendakara 11–12, Vadakara 13–14 (9 h away).
const day = [prog("a", "Coastal safety review", "09:00", "10:00", "v1"), prog("b", "Fisheries harbour visit", "11:00", "12:00", "v2"), prog("c", "Public meeting", "13:00", "14:00", "v3")];
const journeys: PlanJourney[] = [
  { id: "j1", fromProgrammeId: "a", toProgrammeId: "b", departAt: at("10:00"), arriveAt: at("11:00"), travelMinutes: 60 },
  { id: "j2", fromProgrammeId: "b", toProgrammeId: "c", departAt: at("12:00"), arriveAt: at("21:00"), travelMinutes: 540 },
];

describe("issue wording", () => {
  const r = analyseDay(day, journeys, 15);
  const impossible = r.issues.find((i) => i.kind === "IMPOSSIBLE_TRAVEL")!;

  it("an impossible leg says only moving the later programme helps (no 'leave by 03:45')", () => {
    expect(impossible.facts.moveOnly).toBe(true);
    expect(impossible.suggestion).toBe("Ask to move “Public meeting”.");
    const en = issueText(impossible, "en");
    expect(en.title).toBe("Can't reach “Public meeting” on time (8 h late)");
    expect(en.detail).toContain("Travel takes 9 h, but there is only 1 h between them.");
    expect(en.detail).not.toContain("03:45");
  });

  it("every issue has a one-line title and a detail in both languages", () => {
    for (const i of r.issues) {
      for (const l of ["en", "ml"] as const) {
        const t = issueText(i, l);
        expect(t.title.length).toBeGreaterThan(5);
        expect(t.title).not.toContain("\n");
        expect(t.detail.length).toBeGreaterThan(5);
      }
    }
    expect(issueText(impossible, "ml").title).toBe("“Public meeting” സമയത്ത് എത്തില്ല (8 മണിക്കൂർ വൈകും)");
  });

  it("leave-by advice stays when leaving earlier would still work", () => {
    const tight = analyseDay([prog("a", "A", "09:00", "10:00", "v1"), prog("b", "B", "11:00", "12:00", "v2")], [], 15, { "a>b": { minutes: 70, detail: "70 km" } as never });
    const i = tight.issues.find((x) => x.kind === "IMPOSSIBLE_TRAVEL" || x.kind === "TIGHT_BUFFER")!;
    expect(issueText(i, "en").detail).toContain("Leave “A” by 9:35 AM");
  });

  it("a long road trip that cannot be made suggests a train or flight; a short one or a train does not", () => {
    const road = analyseDay(day, journeys.map((j) => ({ ...j, byRoad: true })), 15).issues.find((i) => i.kind === "IMPOSSIBLE_TRAVEL")!;
    expect(road.facts.longRoad).toBe(true);
    expect(issueText(road, "en").detail).toContain("A train or flight may be quicker for a road trip this long.");
    expect(issueText(road, "ml").detail).toContain("ട്രെയിനോ വിമാനമോ");
    // The planned journey is a train: no such advice.
    const train = analyseDay(day, journeys.map((j) => ({ ...j, byRoad: false })), 15).issues.find((i) => i.kind === "IMPOSSIBLE_TRAVEL")!;
    expect(train.facts.longRoad).toBeUndefined();
    expect(issueText(train, "en").detail).not.toContain("train or flight");
    // No journey, a road estimate of 4 h: advice; of 70 min: none.
    const far = analyseDay([prog("a", "A", "09:00", "10:00", "v1"), prog("b", "B", "11:00", "12:00", "v2")], [], 15, { "a>b": { minutes: 240, detail: "160 km" } as never });
    expect(far.issues.find((x) => x.kind === "IMPOSSIBLE_TRAVEL")!.facts.longRoad).toBe(true);
    const near = analyseDay([prog("a", "A", "09:00", "10:00", "v1"), prog("b", "B", "10:30", "12:00", "v2")], [], 15, { "a>b": { minutes: 70, detail: "70 km" } as never });
    expect(near.issues.find((x) => x.kind === "IMPOSSIBLE_TRAVEL")!.facts.longRoad).toBeUndefined();
  });

  it("durations in both languages", () => {
    expect(durationText(45, "en")).toBe("45 min");
    expect(durationText(90, "en")).toBe("1 h 30 min");
    expect(durationText(120, "ml")).toBe("2 മണിക്കൂർ");
    expect(durationText(75, "ml")).toBe("1 മണിക്കൂർ 15 മിനിറ്റ്");
  });
});
