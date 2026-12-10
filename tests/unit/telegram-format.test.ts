import { describe, expect, it } from "vitest";
import { addDays, dayKeyboard, formatDay, monthKeyboard, parseCallback, parseCommand, parseDateText, TELEGRAM_MAX } from "@/lib/telegram-format";

const TODAY = "2026-12-11";

describe("telegram commands", () => {
  it("understands commands with or without a slash", () => {
    expect(parseCommand("schedule")).toEqual({ kind: "schedule" });
    expect(parseCommand("/schedule@ExecOfficeBot")).toEqual({ kind: "schedule" });
    expect(parseCommand("  Today ")).toEqual({ kind: "today" });
    expect(parseCommand("/tomorrow")).toEqual({ kind: "tomorrow" });
    expect(parseCommand("/stop")).toEqual({ kind: "unlink" });
    expect(parseCommand("stop")).toEqual({ kind: "text", text: "stop" });
  });

  it("accepts only well-formed link codes", () => {
    expect(parseCommand("/start abcdefghijklmnop_1234")).toEqual({ kind: "start", code: "abcdefghijklmnop_1234" });
    expect(parseCommand("/start short")).toEqual({ kind: "start", code: null });
    expect(parseCommand("/start ../../etc")).toEqual({ kind: "start", code: null });
    expect(parseCommand("/start")).toEqual({ kind: "start", code: null });
  });
});

describe("keyboards and callbacks", () => {
  it("lists twelve months from this month, crossing the year", () => {
    const k = monthKeyboard(TODAY);
    const all = k.inline_keyboard.flat();
    expect(all).toHaveLength(12);
    expect(all[0]).toEqual({ text: "Dec 2026", callback_data: "m:2026-12" });
    expect(all[1]).toEqual({ text: "Jan 2027", callback_data: "m:2027-01" });
    expect(k.inline_keyboard.every((r) => r.length <= 3)).toBe(true);
  });

  it("lists every day of the month", () => {
    const feb = dayKeyboard("2028-02").inline_keyboard;
    const days = feb.flat().filter((b) => b.callback_data.startsWith("d:"));
    expect(days).toHaveLength(29); // leap year
    expect(days[14].callback_data).toBe("d:2028-02-15");
    expect(feb.at(-1)).toEqual([{ text: "‹ Months", callback_data: "months" }]);
  });

  it("rejects forged or impossible callback data", () => {
    expect(parseCallback("m:2027-01")).toEqual({ kind: "month", month: "2027-01" });
    expect(parseCallback("d:2027-02-28")).toEqual({ kind: "day", date: "2027-02-28" });
    expect(parseCallback("d:2027-02-30")).toBeNull();
    expect(parseCallback("m:2027-13")).toBeNull();
    expect(parseCallback("d:2027-01-15; drop")).toBeNull();
    expect(parseCallback(undefined)).toBeNull();
    expect(parseCallback("x".repeat(65))).toBeNull();
  });
});

describe("typed dates", () => {
  it("uses the chosen month for a bare day number", () => {
    expect(parseDateText("15", TODAY, "2027-01")).toBe("2027-01-15");
    expect(parseDateText("31", TODAY, "2027-02")).toBeNull();
  });

  it("without a chosen month, a bare day is the next such date", () => {
    expect(parseDateText("20", TODAY, null)).toBe("2026-12-20");
    expect(parseDateText("5", TODAY, null)).toBe("2027-01-05");
  });

  it("reads common written forms", () => {
    expect(parseDateText("15 Jan", TODAY, null)).toBe("2027-01-15");
    expect(parseDateText("Jan 15th", TODAY, null)).toBe("2027-01-15");
    expect(parseDateText("15 January 2028", TODAY, null)).toBe("2028-01-15");
    expect(parseDateText("15/01/2027", TODAY, null)).toBe("2027-01-15");
    expect(parseDateText("15-1-27", TODAY, null)).toBe("2027-01-15");
    expect(parseDateText("2027-03-01", TODAY, null)).toBe("2027-03-01");
    expect(parseDateText("today", TODAY, null)).toBe(TODAY);
    expect(parseDateText("tomorrow", TODAY, null)).toBe("2026-12-12");
    expect(parseDateText("hello", TODAY, null)).toBeNull();
    expect(parseDateText("15 ja", TODAY, null)).toBeNull();
  });

  it("adds days across month and year ends", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
});

describe("day message", () => {
  it("lists programmes in plain text and stays within Telegram's limit", () => {
    const text = formatDay("Fri, 11 Dec", [
      {
        executive: "Hon. Executive",
        lines: [{ start: "09:00", end: "10:00", title: "Coastal safety review", venue: "Varkala", status: "Confirmed", cancelled: false, lateMinutes: 15, leaveBy: "09:45" }],
      },
    ]);
    expect(text).toContain("09:00–10:00  Coastal safety review");
    expect(text).toContain("Varkala · Confirmed");
    expect(text).toContain("Expected about 15 min late");
    expect(text).toContain("Leave by 09:45");
    const late = formatDay("Day", [{ executive: null, lines: [{ start: "11:00", end: "12:00", title: "Harbour", venue: null, status: "Confirmed", cancelled: false, lateMinutes: 480, leaveBy: "03:45", clash: true }] }]);
    expect(late).toContain("Expected about 8 h late");
    expect(late).toContain("Clash: not enough time to reach the next programme");
    expect(late).not.toContain("Leave by");
    const long = formatDay("Day", [{ executive: null, lines: Array.from({ length: 200 }, (_, i) => ({ start: "09:00", end: "10:00", title: `Programme ${i} ${"x".repeat(30)}`, venue: null, status: "Planned", cancelled: false, lateMinutes: 0, leaveBy: null })) }]);
    expect(long.length).toBeLessThanOrEqual(TELEGRAM_MAX);
    expect(long.endsWith("(more in the app)")).toBe(true);
  });
});
