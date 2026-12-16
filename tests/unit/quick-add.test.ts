import { describe, expect, it } from "vitest";
import { quickSlot, quickStart, slotTone } from "@/lib/quick-add";

describe("the time in the add popup", () => {
  it("becomes a start and an end, also past midnight", () => {
    expect(quickSlot("2026-12-16", "10:00", 90)).toEqual({ start: "2026-12-16T10:00", end: "2026-12-16T11:30" });
    expect(quickSlot("2026-12-31", "23:30", 60)).toEqual({ start: "2026-12-31T23:30", end: "2027-01-01T00:30" });
  });
  it("refuses a day, time or length that is not offered", () => {
    expect(quickSlot("2027-02-31", "10:00", 60)).toBeNull();
    expect(quickSlot("2026-12-16", "24:00", 60)).toBeNull();
    expect(quickSlot("2026-12-16", "", 60)).toBeNull();
    expect(quickSlot("2026-12-16", "10:00", 45)).toBeNull();
  });
  it("starts at 10:00, or at the next half hour today", () => {
    expect(quickStart(false, "15:10")).toBe("10:00");
    expect(quickStart(true, "15:10")).toBe("15:30");
    expect(quickStart(true, "15:30")).toBe("16:00");
    expect(quickStart(true, "23:45")).toBe("23:30");
  });
});

describe("does it fit", () => {
  const issue = (kind: "OVERLAP" | "IMPOSSIBLE_TRAVEL" | "TIGHT_BUFFER" | "NO_TRAVEL_PLAN" | "MISSING_VENUE", severity: "critical" | "warning") => ({ kind, severity });
  it("red for a clash, amber for little time, green when the travel is known and fits", () => {
    expect(slotTone([issue("TIGHT_BUFFER", "warning"), issue("OVERLAP", "critical")], [{ travelMinutes: 30 }])).toBe("clash");
    expect(slotTone([issue("TIGHT_BUFFER", "warning")], [{ travelMinutes: 30 }])).toBe("tight");
    expect(slotTone([issue("NO_TRAVEL_PLAN", "warning")], [{ travelMinutes: 30 }])).toBe("ok");
    expect(slotTone([issue("MISSING_VENUE", "warning")], [])).toBe("ok");
  });
  it("says so when the travel time is not known, never green", () => {
    expect(slotTone([issue("MISSING_VENUE", "warning"), issue("NO_TRAVEL_PLAN", "warning")], [{ travelMinutes: null }])).toBe("unknown");
  });
});
