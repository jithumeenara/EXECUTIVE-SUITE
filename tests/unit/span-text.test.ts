import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { dmy, spanText } from "@/i18n/format";

describe("spanText", () => {
  it("says years and months", () => {
    expect(spanText({ years: 3, months: 5, days: 8 }, en.units)).toBe("3 years 5 months");
    expect(spanText({ years: 3, months: 5, days: 8 }, ml.units)).toBe("3 വർഷം 5 മാസം");
  });
  it("says one in the singular", () => {
    expect(spanText({ years: 1, months: 1, days: 0 }, en.units)).toBe("1 year 1 month");
  });
  it("says days only when less than a month is left", () => {
    expect(spanText({ years: 0, months: 0, days: 12 }, en.units)).toBe("12 days");
    expect(spanText({ years: 5, months: 0, days: 0 }, en.units)).toBe("5 years");
  });
});

describe("dmy", () => {
  it("writes day/month/year", () => {
    expect(dmy("2025-06-01")).toBe("01/06/2025");
  });
});
