import { describe, expect, it } from "vitest";
import { POSTS, showsDelhi, suggestTermEnd, termLeft, termSpan } from "@/lib/term";

// MP / MLA term (REBUILD.md section 5): 5 years for MLA and Lok Sabha, 6 for Rajya Sabha, minus one day.
describe("suggestTermEnd", () => {
  it("MLA: five years minus one day", () => {
    expect(suggestTermEnd("MLA", "2025-06-01")).toBe("2030-05-31");
  });
  it("Lok Sabha MP: five years minus one day", () => {
    expect(suggestTermEnd("LS", "2024-06-04")).toBe("2029-06-03");
  });
  it("Rajya Sabha MP: six years minus one day", () => {
    expect(suggestTermEnd("RS", "2026-04-03")).toBe("2032-04-02");
  });
  it("a start on the 1st of a month ends on the last day of the month before", () => {
    expect(suggestTermEnd("MLA", "2026-03-01")).toBe("2031-02-28");
    expect(suggestTermEnd("MLA", "2027-03-01")).toBe("2032-02-29");
  });
  it("a start on 29 February ends on 28 February", () => {
    expect(suggestTermEnd("MLA", "2024-02-29")).toBe("2029-02-28");
  });
  it("gives nothing for a date that is not real", () => {
    expect(suggestTermEnd("MLA", "2025-02-30")).toBeNull();
    expect(suggestTermEnd("MLA", "")).toBeNull();
    expect(suggestTermEnd("MLA", "01/06/2025")).toBeNull();
  });
});

describe("termSpan", () => {
  it("counts the last day in: a suggested term is exactly 5 or 6 years", () => {
    expect(termSpan("2025-06-01", "2030-05-31")).toEqual({ years: 5, months: 0, days: 0 });
    expect(termSpan("2026-04-03", "2032-04-02")).toEqual({ years: 6, months: 0, days: 0 });
  });
  it("counts years, months and days", () => {
    expect(termSpan("2025-06-01", "2027-08-10")).toEqual({ years: 2, months: 2, days: 10 });
  });
  it("is null when the end is not after the start", () => {
    expect(termSpan("2025-06-01", "2025-06-01")).toBeNull();
    expect(termSpan("2025-06-01", "2024-06-01")).toBeNull();
  });
});

describe("termLeft", () => {
  it("counts from today to the last day, the last day included", () => {
    // Prototype: term to 31/05/2030, on 24/12/2026 there are 3 years 5 months and some days left.
    expect(termLeft("2030-05-31", "2026-12-24")).toEqual({ years: 3, months: 5, days: 8 });
  });
  it("is one day on the last day", () => {
    expect(termLeft("2030-05-31", "2030-05-31")).toEqual({ years: 0, months: 0, days: 1 });
  });
  it("is null once the term is over", () => {
    expect(termLeft("2030-05-31", "2030-06-01")).toBeNull();
  });
});

describe("posts", () => {
  it("are MLA, Lok Sabha MP and Rajya Sabha MP", () => {
    expect([...POSTS]).toEqual(["MLA", "LS", "RS"]);
  });
  it("hide the Delhi parts only for an MLA", () => {
    expect(showsDelhi("MLA")).toBe(false);
    expect(showsDelhi("LS")).toBe(true);
    expect(showsDelhi("RS")).toBe(true);
  });
});
