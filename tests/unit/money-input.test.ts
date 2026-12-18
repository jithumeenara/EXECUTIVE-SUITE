import { describe, expect, it } from "vitest";
import { MAX_PAISE, parsePaise } from "@/lib/money-input";

describe("parsePaise", () => {
  it("reads rupees with Indian grouping and the rupee sign", () => {
    expect(parsePaise("1,250.50")).toBe(125050);
    expect(parsePaise("₹ 25000")).toBe(2500000);
    expect(parsePaise("0.05")).toBe(5);
  });
  it("refuses zero, negative, empty and words", () => {
    for (const v of ["0", "0.00", "-5", "", "abc", "1.234", "12e3"]) expect(parsePaise(v)).toBeNull();
  });
  it("refuses more than the cap", () => {
    expect(parsePaise("10000000")).toBe(MAX_PAISE);
    expect(parsePaise("10000001")).toBeNull();
    expect(parsePaise("999999999")).toBeNull();
  });
});
