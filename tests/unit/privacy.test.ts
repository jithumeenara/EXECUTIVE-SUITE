import { describe, expect, it } from "vitest";
import { lookFor, phonesBefore, samePhone } from "@/lib/privacy";

describe("personal data", () => {
  it("counts months back, also over a short month and a year", () => {
    expect(phonesBefore(new Date("2026-12-25T10:00:00Z"), 12).toISOString()).toBe("2025-12-25T10:00:00.000Z");
    expect(phonesBefore(new Date("2026-08-31T10:00:00Z"), 6).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(phonesBefore(new Date("2028-02-29T10:00:00Z"), 12).toISOString()).toBe("2027-02-28T10:00:00.000Z");
  });
  it("tells a number from a name", () => {
    expect(lookFor(" +91 94470 12345 ")).toEqual({ phone: "9447012345" });
    expect(lookFor("12345")).toBeNull();
    expect(lookFor("a")).toBeNull();
    expect(lookFor("  Anil   Kumar ")).toEqual({ name: "Anil Kumar" });
  });
  it("the same number is found however it was typed", () => {
    expect(samePhone("0 94470-12345", "9447012345")).toBe(true);
    expect(samePhone("9447012346", "9447012345")).toBe(false);
    expect(samePhone(null, "9447012345")).toBe(false);
  });
});
