import { describe, expect, it } from "vitest";
import { isToken, isValidFor, linkState, ORGANISER_KINDS, plainText } from "@/lib/organiser-link";

describe("the organiser's link", () => {
  const now = new Date("2027-01-10T06:00:00Z");
  const at = (min: number) => new Date(now.getTime() + min * 60_000);
  it("works until its time, once, and not after it was ended", () => {
    expect(linkState({ usedAt: null, endedAt: null, expiresAt: at(1) }, now)).toBe("open");
    expect(linkState({ usedAt: null, endedAt: null, expiresAt: now }, now)).toBe("over");
    expect(linkState({ usedAt: null, endedAt: at(-1), expiresAt: at(9) }, now)).toBe("over");
    expect(linkState({ usedAt: at(-1), endedAt: null, expiresAt: at(9) }, now)).toBe("used");
  });
  it("takes only the offered lengths and kinds", () => {
    expect([15, 20, 60, 1440].every(isValidFor)).toBe(true);
    for (const n of [0, -15, 16, 999999, NaN]) expect(isValidFor(n)).toBe(false);
    expect(ORGANISER_KINDS).not.toContain("private");
  });
  it("knows a token by its shape and takes hidden signs out of what is typed", () => {
    expect(isToken("a".repeat(32))).toBe(true);
    for (const t of ["", "a".repeat(31), "a".repeat(33), "../" + "a".repeat(29), null]) expect(isToken(t)).toBe(false);
    expect(plainText("a\u0000b\u202ec\nd")).toBe("a b c\nd");
    expect(plainText(5)).toBe("");
  });
});
