import { describe, expect, it } from "vitest";
import { addMonths, dayDots, isMonth, monthGrid, weekDays, weekStart } from "@/lib/calendar";
import { clockWords } from "@/i18n/format";

describe("calendar", () => {
  it("lays December 2026 out from Sunday, with empty cells around it", () => {
    const g = monthGrid("2026-12");
    expect(g[0]).toEqual([null, null, "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
    expect(g.at(-1)).toEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", null, null]);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
  });
  it("counts February in a leap year", () => {
    expect(monthGrid("2028-02").flat().filter(Boolean)).toHaveLength(29);
  });
  it("moves months across the year", () => {
    expect(addMonths("2026-12", 1)).toBe("2027-01");
    expect(addMonths("2026-01", -1)).toBe("2025-12");
  });
  it("starts the week on Sunday", () => {
    expect(weekStart("2026-12-24")).toBe("2026-12-20");
    expect(weekStart("2026-12-20")).toBe("2026-12-20");
    expect(weekDays("2026-12-27")).toEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
  });
  it("takes only real months from the address", () => {
    expect(isMonth("2026-12")).toBe(true);
    expect(isMonth("2026-13")).toBe(false);
    expect(isMonth("1999-01")).toBe(false);
    expect(isMonth(["2026-12"])).toBe(false);
  });
  it("shows at most three dots", () => {
    expect(dayDots(["done", "next", "ask", "no"])).toEqual(["done", "next", "ask"]);
  });
  it("says times as people do", () => {
    const w = { am: "am", pm: "pm", parts: { morning: "രാവിലെ", noon: "ഉച്ച", evening: "വൈകിട്ട്", night: "രാത്രി" } };
    expect(clockWords("10:00", "ml", w)).toBe("രാവിലെ 10:00");
    expect(clockWords("18:05", "ml", w)).toBe("വൈകിട്ട് 6:05");
    expect(clockWords("00:30", "en", w)).toBe("12:30 am");
    expect(clockWords("12:15", "en", w)).toBe("12:15 pm");
  });
});
