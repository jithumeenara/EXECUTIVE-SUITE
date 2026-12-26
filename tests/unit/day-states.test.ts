import { describe, expect, it } from "vitest";
import { dayStatesOf, inDelhi, isWeekend, mainSpot, type SeenAt } from "@/lib/day-states";

const seen: SeenAt[] = [
  { day: "2026-12-26", at: 3, spot: "TN" },
  { day: "2026-12-26", at: 1, spot: "KL" },
  { day: "2026-12-26", at: 2, spot: "KL" },
  { day: "2026-12-27", at: 1, spot: "DL" },
  { day: "2026-12-27", at: 2, spot: "PARL" },
  { day: "2026-12-28", at: 1, spot: "DL" },
];

describe("the state of a day", () => {
  it("in the order of the day, each once", () => {
    expect(dayStatesOf(seen, new Set(), true).get("2026-12-26")).toEqual({ spots: ["KL", "TN"], parliament: false });
    expect(mainSpot(["TN", "KL"])).toBe("TN");
    expect(mainSpot(["KL"])).toBe("KL");
    expect(mainSpot([])).toBeNull();
  });

  it("Delhi and the Parliament are one", () => {
    const m = dayStatesOf(seen, new Set(["2026-12-28", "2026-12-29"]), true);
    expect(m.get("2026-12-27")?.spots).toEqual(["PARL"]);
    expect(m.get("2026-12-28")).toEqual({ spots: ["PARL"], parliament: true });
    expect(inDelhi(m.get("2026-12-29"))).toBe(true);
    expect(inDelhi(m.get("2026-12-26"))).toBe(false);
  });

  it("the assembly stands for its day in Kerala", () => {
    const at = (spots: SeenAt["spot"][]) => dayStatesOf(spots.map((spot, i) => ({ day: "2027-01-20", at: i, spot })), new Set(), false).get("2027-01-20")?.spots;
    expect(at(["KL", "ASM"])).toEqual(["ASM"]);
    expect(at(["ASM", "KL", "TN"])).toEqual(["ASM", "TN"]);
    expect(mainSpot(["TN", "ASM"])).toBe("ASM");
  });

  it("a member of the assembly is never shown Delhi", () => {
    const m = dayStatesOf(seen, new Set(["2026-12-29"]), false);
    expect([...m.keys()]).toEqual(["2026-12-26"]);
  });

  it("a session leaves out Saturday and Sunday", () => {
    expect(["2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"].map(isWeekend)).toEqual([false, true, true, false]);
  });
});
