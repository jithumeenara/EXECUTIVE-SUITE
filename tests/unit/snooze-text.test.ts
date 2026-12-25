import { describe, expect, it } from "vitest";
import { readSnooze } from "@/lib/snooze-text";

describe("another time, as people type it", () => {
  it("reads minutes", () => {
    const all: [string, number][] = [["25", 25], ["൨൫", 25], [" 25 മിനിറ്റ് ", 25], ["25മിനിറ്റ്", 25], ["1 മണിക്കൂർ", 60], ["1 മണിക്കൂര്\u200d", 60], ["1 മണിക്കൂർ 20 മിനിറ്റ്", 80], ["1h 20m", 80], ["ഒരു മണിക്കൂർ കൂടി", 60], ["അര മണിക്കൂർ", 30], ["half an hour", 30], ["12 hours", 720], ["20 min.", 20]];
    for (const [text, n] of all) expect(readSnooze(text, "minutes"), text).toBe(n);
  });
  it("reads days", () => {
    const all: [string, number][] = [["2 ആഴ്ച", 14], ["10", 10], ["1 week 2 days", 9], ["365", 365], ["മൂന്ന് ദിവസം", 3]];
    for (const [text, n] of all) expect(readSnooze(text, "days"), text).toBe(n);
  });
  it("refuses what is unclear or outside the limits", () => {
    for (const t of ["", "0", "721", "13 hours", "നാളെ", "-5", "2.5", "1/2", "20 30", "20 min 1 hour", "5 days", "5 min 5 min", "10-15", "9".repeat(80), "constructor min"]) expect(readSnooze(t, "minutes"), t).toBeNull();
    for (const t of ["0", "366", "53 weeks", "20 min", "2 ആഴ്ച 2 ആഴ്ച", "next week"]) expect(readSnooze(t, "days"), t).toBeNull();
  });
});
