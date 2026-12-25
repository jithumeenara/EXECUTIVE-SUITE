import { describe, expect, it } from "vitest";
import { dayOf, MAX_PAISE } from "@/lib/fund-input";

describe("days typed in the fund forms", () => {
  it("takes real days of 2000–2100 only", () => {
    expect(dayOf("2026-12-25")).toBe("2026-12-25");
    expect(dayOf("2100-12-31")).toBe("2100-12-31");
    expect(dayOf("2027-02-29")).toBeNull();
    expect(dayOf("2926-12-31")).toBeNull();
    expect(dayOf("0100-01-01")).toBeNull();
    expect(dayOf("1999-12-31")).toBeNull();
    expect(dayOf(" 2026-12-25")).toBeNull();
    expect(dayOf(20261225)).toBeNull();
  });
  it("the largest amount is ₹1,000 crore", () => {
    expect(MAX_PAISE).toBe(1_000 * 1_00_00_000 * 100);
  });
});
