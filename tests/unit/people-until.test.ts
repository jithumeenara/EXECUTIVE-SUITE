import { describe, expect, it } from "vitest";
import { isOver, readUntil } from "@/lib/people";

describe("the last day of something temporary", () => {
  it("empty is none; today to two years ahead; nothing else", () => {
    expect(readUntil("", "2026-12-25")).toBeNull();
    expect(readUntil("2026-12-25", "2026-12-25")).toBe("2026-12-25");
    for (const bad of ["2026-12-24", "2029-01-01", "2027-02-31", "tomorrow", "2027-1-1"]) expect(readUntil(bad, "2026-12-25"), bad).toBe("bad");
  });
  it("the last day itself still counts", () => {
    const d = new Date("2026-12-25T00:00:00Z");
    expect(isOver(d, "2026-12-25")).toBe(false);
    expect(isOver(d, "2026-12-26")).toBe(true);
    expect(isOver(null, "2026-12-26")).toBe(false);
  });
});
