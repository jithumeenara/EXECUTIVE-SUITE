import { describe, expect, it } from "vitest";
import { dayText, monthText, packRows, readAsked, readSheetTime, sheetLines, unpackRows, type SheetRow } from "@/lib/day-sheet";

const TODAY = "2026-12-25";
const row = (x: Partial<SheetRow> = {}): SheetRow => ({ start: "10:00", reach: null, leave: null, title: "Library day", place: "Kollam", ...x });

describe("what is asked for", () => {
  it.each(["schedule", "Schedule", "/schedule", "SCHEDULE ", "/schedule@es_bot", "ഷെഡ്യൂൾ", "പരിപാടികൾ"])("“%s”: which one is asked", (x) => expect(readAsked(x, TODAY)).toEqual({ type: "ask" }));
  it.each([
    ["25/12/2026", "2026-12-25"],
    ["5-1-27", "2027-01-05"],
    ["31.12", "2026-12-31"],
    ["2027-02-01", "2027-02-01"],
    ["൨൬/൧൨/൨൦൨൬", "2026-12-26"],
    ["today", TODAY],
    ["നാളെ", "2026-12-26"],
  ])("“%s” is %s", (x, day) => expect(readAsked(x, TODAY)).toEqual({ type: "day", day }));
  it.each(["31/02/2026", "12/25/2026", "0/0"])("“%s” is no date", (x) => expect(readAsked(x, TODAY)).toEqual({ type: "badDate" }));
  it.each(["20", "1 hour 20 minutes", "hello", "schedule a meeting with the minister", "", "25/12/2026 and more"])("“%s” is left to the others", (x) => expect(readAsked(x, TODAY)).toBeNull());
});

describe("the schedule in words", () => {
  it("a private programme has no name; without a login nothing of it is said", () => {
    const rows = [row(), row({ start: "14:00", title: null, place: null })];
    expect(dayText(TODAY, rows, "en", false)).toContain("🔒 2:00 PM · Private programme");
    expect(dayText(TODAY, rows, "en", true)).not.toContain("2:00 PM");
    expect(sheetLines([row({ title: null })], "en", true)).toEqual(["Nothing is on the schedule."]);
  });
  it("says when to be there and when to leave", () => {
    const text = dayText(TODAY, [row({ reach: "09:45", leave: "08:30" })], "en", false);
    expect(text).toContain("25/12/2026, Friday");
    expect(text).toContain("⏱ be there by 9:45 AM\n🚗 leave by 8:30 AM");
  });
  it("a day with very many stays one message Telegram takes", () => {
    const rows = Array.from({ length: 60 }, () => row({ title: "x".repeat(200), place: "y".repeat(200), reach: "09:00", leave: "08:00" }));
    expect(dayText(TODAY, rows, "ml", false).length).toBeLessThan(4096);
  });
  it("a month: only the days with something, in parts of a size Telegram takes", () => {
    const day = (n: number) => `2026-12-${String(n).padStart(2, "0")}`;
    const few = monthText("2026-12", [{ day: day(1), rows: [] }, { day: day(2), rows: [row()] }], "en");
    expect(few).toHaveLength(1);
    expect(few[0]).not.toContain("01/12/2026");
    expect(few[0]).toContain("02/12/2026, Wednesday");
    const many = monthText("2026-12", Array.from({ length: 31 }, (_, i) => ({ day: day(i + 1), rows: Array.from({ length: 12 }, () => row({ title: "<b>".repeat(30) })) })), "ml");
    expect(many.length).toBeLessThanOrEqual(7);
    for (const m of many) expect(m.length).toBeLessThan(4096);
    expect(monthText("2026-12", [], "en")[0]).toContain("Nothing is on the schedule of this month.");
  });
  it("broken settings and rows fall back", () => {
    expect(readSheetTime("25:00")).toBe("07:00");
    expect(readSheetTime("06:30")).toBe("06:30");
    expect(unpackRows("{")).toEqual([]);
    expect(unpackRows(packRows([row()]))).toEqual([row()]);
  });
});
