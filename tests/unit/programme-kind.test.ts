import { describe, expect, it } from "vitest";
import { followUpDue, guessKind, missedKey, missedReason } from "@/lib/programme-kind";

const ist = (s: string) => new Date(`${s}+05:30`);

describe("a first guess from the title", () => {
  it.each([
    ["Wedding of Anu and Rahul", "WEDDING"],
    ["കല്യാണം - രാജന്റെ മകൾ", "WEDDING"],
    ["വിവാഹ സൽക്കാരം", "WEDDING"],
    ["Birthday of Meera", "BIRTHDAY"],
    ["പിറന്നാൾ ആഘോഷം", "BIRTHDAY"],
    ["House warming at Kollam", "FUNCTION"],
    ["ഗൃഹപ്രവേശം", "FUNCTION"],
    ["District development meeting", "OFFICIAL"],
    ["", "OFFICIAL"],
  ])("%s → %s", (title, kind) => expect(guessKind(title)).toBe(kind));
});

describe("when a personal function counts as missed", () => {
  const now = ist("2026-12-18T09:00");
  const end = ist("2026-12-17T20:00");
  it("official programmes and drafts never count", () => {
    expect(missedReason({ kind: "OFFICIAL", status: "CANCELLED", officialEnd: end }, now)).toBeNull();
    expect(missedReason({ kind: "WEDDING", status: "DRAFT", officialEnd: end }, now)).toBeNull();
  });
  it("cancelled or postponed counts at once, even before the day", () => {
    const later = ist("2026-12-30T12:00");
    expect(missedReason({ kind: "WEDDING", status: "CANCELLED", officialEnd: later }, now)).toBe("cancelled");
    expect(missedReason({ kind: "BIRTHDAY", status: "POSTPONED", officialEnd: later }, now)).toBe("postponed");
  });
  it("planned or confirmed counts only after its IST day", () => {
    expect(missedReason({ kind: "FUNCTION", status: "CONFIRMED", officialEnd: end }, now)).toBe("notMarked");
    expect(missedReason({ kind: "FUNCTION", status: "PLANNED", officialEnd: end }, ist("2026-12-17T23:59"))).toBeNull();
  });
  it("en route, ongoing or completed means the executive went", () => {
    for (const status of ["EN_ROUTE", "ONGOING", "COMPLETED"]) expect(missedReason({ kind: "WEDDING", status, officialEnd: end }, now)).toBeNull();
  });
});

describe("when the task is due", () => {
  it("10:00 IST the day after the function", () => {
    expect(followUpDue(ist("2026-12-17T20:00"), ist("2026-12-18T00:05")).toISOString()).toBe(ist("2026-12-18T10:00").toISOString());
    expect(followUpDue(ist("2026-12-30T12:00"), ist("2026-12-18T09:00")).toISOString()).toBe(ist("2026-12-31T10:00").toISOString());
  });
  it("the next 10:00 IST when that has passed", () => {
    expect(followUpDue(ist("2026-12-15T20:00"), ist("2026-12-18T09:00")).toISOString()).toBe(ist("2026-12-18T10:00").toISOString());
    expect(followUpDue(ist("2026-12-15T20:00"), ist("2026-12-18T11:00")).toISOString()).toBe(ist("2026-12-19T10:00").toISOString());
  });
  it("one key per programme", () => expect(missedKey("p1")).toBe("missed-function:p1"));
});
