import { describe, expect, it } from "vitest";
import { PROGRAMME_TRANSITIONS, statusSteps, type ProgrammeStatusValue } from "@/lib/labels";

// The programme's status card: one red button, at most one beside it, the rest in the popup.
const steps = (from: ProgrammeStatusValue, without: ProgrammeStatusValue[] = []) =>
  statusSteps(from, PROGRAMME_TRANSITIONS[from].filter((s) => s !== "CANCELLED" && s !== "POSTPONED" && !without.includes(s)));

describe("the next step of a programme", () => {
  it("offers what comes next, with the furthest step as the main one", () => {
    expect(steps("CONFIRMED")).toEqual({ main: "ONGOING", steps: ["EN_ROUTE", "ONGOING"], more: ["PLANNED"] });
    expect(steps("PLANNED")).toEqual({ main: "ONGOING", steps: ["EN_ROUTE", "ONGOING"], more: ["CONFIRMED"] });
    expect(steps("ONGOING")).toEqual({ main: "COMPLETED", steps: ["COMPLETED"], more: [] });
    expect(steps("DRAFT")).toEqual({ main: "CONFIRMED", steps: ["PLANNED", "CONFIRMED"], more: [] });
    expect(steps("CANCELLED")).toEqual({ main: "PLANNED", steps: ["PLANNED"], more: [] });
  });

  it("a step back is never the suggestion", () => {
    // Before its day a confirmed programme can only go back to planning: that stays in the popup.
    expect(steps("CONFIRMED", ["EN_ROUTE", "ONGOING"])).toEqual({ main: null, steps: [], more: ["PLANNED"] });
    expect(steps("EN_ROUTE")).toEqual({ main: "ONGOING", steps: ["ONGOING"], more: ["CONFIRMED"] });
    expect(steps("COMPLETED")).toEqual({ main: null, steps: [], more: ["ONGOING"] });
  });

  it("nothing allowed is lost or shown twice", () => {
    for (const from of Object.keys(PROGRAMME_TRANSITIONS) as ProgrammeStatusValue[]) {
      const r = statusSteps(from, PROGRAMME_TRANSITIONS[from]);
      expect([...r.steps, ...r.more].sort()).toEqual([...PROGRAMME_TRANSITIONS[from]].sort());
      expect(r.steps.length).toBeLessThanOrEqual(2);
    }
  });
});
