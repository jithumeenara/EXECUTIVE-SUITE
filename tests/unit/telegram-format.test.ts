import { describe, expect, it } from "vitest";
import { addDays, dayKeyboard, finishQuestion, formatDay, monthKeyboard, parseCallback, parseCommand, parseDateText, parseMinutes, pendingExtend, startQuestion, TELEGRAM_MAX } from "@/lib/telegram-format";

const TODAY = "2026-12-11";

describe("telegram commands", () => {
  it("understands commands with or without a slash", () => {
    expect(parseCommand("schedule")).toEqual({ kind: "schedule" });
    expect(parseCommand("/schedule@ExecOfficeBot")).toEqual({ kind: "schedule" });
    expect(parseCommand("  Today ")).toEqual({ kind: "today" });
    expect(parseCommand("/tomorrow")).toEqual({ kind: "tomorrow" });
    expect(parseCommand("/stop")).toEqual({ kind: "unlink" });
    expect(parseCommand("/next")).toEqual({ kind: "next" });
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
    // A day the next month lacks moves on to the first month that has it.
    expect(parseDateText("30", "2027-01-31", null)).toBe("2027-03-30");
    expect(parseDateText("31", "2027-04-15", null)).toBe("2027-05-31");
    expect(parseDateText("32", TODAY, null)).toBeNull();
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
    expect(text.split("\n")[0]).toBe("<b>📅 Fri, 11 Dec</b>");
    expect(text).toContain("<b>👤 Hon. Executive</b>");
    expect(text).toContain("<b>09:00–10:00</b>  Coastal safety review");
    expect(text).toContain("Varkala · Confirmed");
    expect(text).toContain("Expected about 15 min late");
    expect(text).toContain("Leave by 09:45");
    const late = formatDay("Day", [{ executive: null, lines: [{ start: "11:00", end: "12:00", title: "Harbour", venue: null, status: "Confirmed", cancelled: false, lateMinutes: 480, leaveBy: "03:45", clash: true }] }]);
    expect(late).toContain("Expected about 8 h late");
    expect(late).toContain("Clash: not enough time to reach the next programme");
    expect(late).not.toContain("Leave by");
    // What people typed is escaped: it can never add a link or bold text.
    const odd = formatDay("Day", [{ executive: "A <b>", lines: [{ start: "09:00", end: "10:00", title: `<a href="https://x.example">Tom & Jerry</a>`, venue: "R&D", status: "Planned", cancelled: false, lateMinutes: 0, leaveBy: null }] }]);
    expect(odd).toContain(`&lt;a href="https://x.example"&gt;Tom &amp; Jerry&lt;/a&gt;`);
    expect(odd).toContain("<b>👤 A &lt;b&gt;</b>");
    expect(odd).toContain("R&amp;D");
    expect(odd).not.toContain("<a ");
    const long = formatDay("Day", [{ executive: null, lines: Array.from({ length: 200 }, (_, i) => ({ start: "09:00", end: "10:00", title: `Programme ${i} ${"x".repeat(30)}`, venue: null, status: "Planned", cancelled: false, lateMinutes: 0, leaveBy: null })) }]);
    expect(long.length).toBeLessThanOrEqual(TELEGRAM_MAX);
    expect(long.endsWith("(more in the app)")).toBe(true);
  });
});

describe("programme buttons", () => {
  const ID = "01a25fa9-e1cc-708b-a94b-f835cdf4885f";
  it("parses only known verbs with a real id", () => {
    for (const verb of ["start", "held", "done", "x15", "x30", "x45"]) expect(parseCallback(`p:${verb}:${ID}`)).toEqual({ kind: "programme", verb, programmeId: ID, fromEnd: null });
    expect(parseCallback(`p:x15:${ID}:!!`)).toBeNull();
    expect(parseCallback(`p:cancel:${ID}`)).toBeNull(); // cancelling always needs a reason in the app
    expect(parseCallback(`p:x60:${ID}`)).toBeNull();
    expect(parseCallback("p:start:not-a-uuid")).toBeNull();
    expect(parseCallback(`p:start:${ID}:extra`)).toBeNull();
  });
  it("asks whether it started, or whether it took place once it is over", () => {
    const base = { programmeId: ID, title: "Harbour visit", executive: "Hon. Executive", start: "11:00", venue: "Neendakara" };
    const open = startQuestion({ ...base, ended: false });
    expect(open.text).toBe("❓ <b>Has it started?</b>\nHarbour visit\n📍 Neendakara\n👤 Hon. Executive · planned 11:00");
    expect(open.keyboard.inline_keyboard.flat().map((b) => b.callback_data)).toEqual([`p:start:${ID}`]);
    const over = startQuestion({ ...base, venue: null, ended: true });
    expect(over.text).toBe("❓ <b>Did it take place?</b>\nHarbour visit\n👤 Hon. Executive · 11:00");
    expect(startQuestion({ ...base, title: "A & <B>", ended: false }).text).toContain("\nA &amp; &lt;B&gt;\n");
    expect(over.keyboard.inline_keyboard.flat().map((b) => b.callback_data)).toEqual([`p:held:${ID}`]);
  });
  it("offers Completed and the running-over choices when it should have ended", () => {
    const end = new Date("2026-12-11T12:00:00+05:30");
    const q = finishQuestion({ programmeId: ID, title: "Harbour visit", executive: "Hon. Executive", end });
    expect(q.text).toBe("❓ <b>Has it finished?</b>\nHarbour visit\n👤 Hon. Executive · expected to end 12:00");
    const tag = Math.floor(end.getTime() / 60_000).toString(36);
    expect(q.keyboard.inline_keyboard.flat().map((b) => b.callback_data)).toEqual([`p:done:${ID}`, `p:x15:${ID}:${tag}`, `p:x30:${ID}:${tag}`, `p:x45:${ID}:${tag}`, `p:xoth:${ID}:${tag}`]);
    // The end shown travels with the button, so a second answer does not extend again.
    expect(parseCallback(`p:x15:${ID}:${tag}`)).toEqual({ kind: "programme", verb: "x15", programmeId: ID, fromEnd: end });
    // Every button fits Telegram's 64-byte callback limit.
    for (const b of q.keyboard.inline_keyboard.flat()) expect(new TextEncoder().encode(b.callback_data).length).toBeLessThanOrEqual(64);
  });
});

describe("typed running-over minutes", () => {
  it("reads plain minute counts only", () => {
    expect(parseMinutes("20")).toBe(20);
    expect(parseMinutes(" +25 min ")).toBe(25);
    expect(parseMinutes("90 minutes")).toBe(90);
    expect(parseMinutes("twenty")).toBeNull();
    expect(parseMinutes("20; DROP")).toBeNull();
    expect(parseMinutes("1000")).toBeNull();
  });

  it("knows when the chat waits for minutes, and for which programme and end", () => {
    const ID = "0193b3c0-0000-7000-8000-000000000001";
    const end = new Date("2026-12-11T06:30:00Z");
    const tag = Math.floor(end.getTime() / 60_000).toString(36);
    expect(pendingExtend(`x:${ID}:${tag}`)).toEqual({ programmeId: ID, fromEnd: end });
    expect(pendingExtend("2026-12")).toBeNull();
    expect(pendingExtend(`x:not-a-uuid:${tag}`)).toBeNull();
    expect(pendingExtend(null)).toBeNull();
    // A tag that is not a real time is refused (no "first answer counts" check could run on it).
    expect(pendingExtend(`x:${ID}:zzzzzzzzzz`)).toBeNull();
  });
});
