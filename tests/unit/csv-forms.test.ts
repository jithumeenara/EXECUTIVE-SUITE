import { describe, expect, it } from "vitest";
import { csvCell } from "@/lib/csv";
import { rupees, optionalText } from "@/lib/forms";
import { safeNext } from "@/lib/safe-next";
import { PROGRAMME_TRANSITIONS } from "@/lib/labels";

describe("csvCell", () => {
  it("neutralises spreadsheet formulas", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("@cmd")).toBe("'@cmd");
  });
  it("keeps negative numbers as numbers", () => {
    expect(csvCell("-1250.00")).toBe("-1250.00");
  });
  it("quotes commas and quotes", () => {
    expect(csvCell('Taxi, "airport"')).toBe('"Taxi, ""airport"""');
  });
});

describe("rupees", () => {
  const r = rupees("Amount");
  it("converts to paise", () => {
    expect(r.parse("1,250.50")).toBe(125050);
    expect(r.parse("₹ 99")).toBe(9900);
  });
  it("rejects bad amounts", () => {
    expect(r.safeParse("0").success).toBe(false);
    expect(r.safeParse("12.345").success).toBe(false);
    expect(r.safeParse("abc").success).toBe(false);
  });
});

describe("optionalText", () => {
  it("treats missing and blank as null", () => {
    expect(optionalText().parse(undefined)).toBeNull();
    expect(optionalText().parse("   ")).toBeNull();
    expect(optionalText().parse(" x ")).toBe("x");
  });
});

describe("safeNext", () => {
  it("blocks open redirects", () => {
    expect(safeNext("https://evil.example")).toBe("/");
    expect(safeNext("//evil.example")).toBe("/");
    expect(safeNext("/\\evil.example")).toBe("/");
    expect(safeNext("/programmes")).toBe("/programmes");
  });
});

describe("programme transitions", () => {
  it("never allows leaving COMPLETED except back to ONGOING", () => {
    expect(PROGRAMME_TRANSITIONS.COMPLETED).toEqual(["ONGOING"]);
  });
  it("every target is a known status", () => {
    const all = Object.keys(PROGRAMME_TRANSITIONS);
    for (const targets of Object.values(PROGRAMME_TRANSITIONS)) for (const t of targets) expect(all).toContain(t);
  });
});
