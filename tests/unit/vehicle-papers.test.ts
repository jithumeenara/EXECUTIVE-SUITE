import { describe, expect, it } from "vitest";
import { LICENCE_RE, cleanLicence, readValidUntil, validState } from "@/lib/people";
import { isPaperKind, USUAL_PAPERS } from "@/lib/vehicle-papers";

const today = "2026-12-25";

describe("papers and licences", () => {
  it("a last day may be over already or many years ahead, but must be a real day", () => {
    expect(readValidUntil("", today)).toBeNull();
    expect(readValidUntil("2025-01-31", today)).toBe("2025-01-31");
    expect(readValidUntil("2046-12-25", today)).toBe("2046-12-25");
    for (const bad of ["2026-02-30", "31/01/2027", "0026-12-25", "9999-01-01"]) expect(readValidUntil(bad, today), bad).toBe("bad");
  });

  it("valid on its last day, over the day after, warned 30 days before", () => {
    expect(validState("2026-12-24", today)).toBe("over");
    expect(validState("2026-12-25", today)).toBe("soon");
    expect(validState("2027-01-24", today)).toBe("soon");
    expect(validState("2027-01-25", today)).toBe("ok");
    expect(validState(null, today)).toBe("ok");
  });

  it("a licence number is tidied, and words are refused", () => {
    expect(cleanLicence(" kl02  20110012345 ")).toBe("KL02 20110012345");
    for (const ok of ["KL02 20110012345", "KL-02/2011/0012345"]) expect(LICENCE_RE.test(ok), ok).toBe(true);
    for (const bad of ["LICENCE", "KL1", "<B>12345</B>", "1".repeat(26)]) expect(LICENCE_RE.test(bad), bad).toBe(false);
  });

  it("the four papers asked for", () => {
    expect(USUAL_PAPERS).toEqual(["insurance", "pollution", "fitness", "tax"]);
    expect(isPaperKind("rc")).toBe(false);
  });
});
