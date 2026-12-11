import { describe, expect, it } from "vitest";
import { DAILY_WINDOW_MIN, QUESTION_DELAY_MIN, QUESTION_STALE_MIN, dailyDue, departureDue, formatClock, istMinuteOfDay, parseClock, questionDue, reminderKey, reminderSettings } from "@/lib/reminders";

const ist = (s: string) => new Date(`${s}+05:30`);
const MIN = 60_000;

describe("reminder settings", () => {
  it("reads HH:MM clocks and rejects anything else", () => {
    expect(parseClock("06:30")).toBe(390);
    expect(parseClock(" 21:00 ")).toBe(1260);
    expect(parseClock("24:00")).toBeNull();
    expect(parseClock("6:30")).toBeNull();
    expect(parseClock("off")).toBeNull();
    expect(parseClock(null)).toBeNull();
    expect(formatClock(390)).toBe("06:30");
  });
  it("uses the defaults when empty or invalid, and 'off' switches a reminder off", () => {
    expect(reminderSettings({})).toEqual({ morning: 390, evening: 1260, departureLead: 30 });
    expect(reminderSettings({ morning: "07:15", evening: "OFF", departureLead: "45" })).toEqual({ morning: 435, evening: null, departureLead: 45 });
    expect(reminderSettings({ morning: "25:00", departureLead: "off" })).toEqual({ morning: 390, evening: 1260, departureLead: null });
    expect(reminderSettings({ departureLead: "2" }).departureLead).toBe(30); // below 5 minutes: default
    expect(reminderSettings({ departureLead: "181" }).departureLead).toBe(30);
    expect(reminderSettings({ departureLead: "12.5" }).departureLead).toBe(30);
  });
});

describe("when reminders are due", () => {
  it("counts minutes in IST", () => {
    expect(istMinuteOfDay(ist("2026-12-11T00:00:00"))).toBe(0);
    expect(istMinuteOfDay(ist("2026-12-11T06:30:00"))).toBe(390);
    expect(istMinuteOfDay(new Date("2026-12-10T18:30:00Z"))).toBe(0);
  });
  it("sends a daily message from its time for a window, then gives up for the day", () => {
    expect(dailyDue(ist("2026-12-11T06:29:00"), 390)).toBe(false);
    expect(dailyDue(ist("2026-12-11T06:30:00"), 390)).toBe(true);
    expect(dailyDue(new Date(ist("2026-12-11T06:30:00").getTime() + (DAILY_WINDOW_MIN - 1) * MIN), 390)).toBe(true);
    expect(dailyDue(new Date(ist("2026-12-11T06:30:00").getTime() + DAILY_WINDOW_MIN * MIN), 390)).toBe(false);
    expect(dailyDue(ist("2026-12-11T06:30:00"), null)).toBe(false);
  });
  it("reminds about a departure only in the lead time before it", () => {
    const depart = ist("2026-12-11T10:00:00");
    expect(departureDue(depart, ist("2026-12-11T09:29:00"), 30)).toBe(false);
    expect(departureDue(depart, ist("2026-12-11T09:30:00"), 30)).toBe(true);
    expect(departureDue(depart, ist("2026-12-11T09:59:00"), 30)).toBe(true);
    expect(departureDue(depart, ist("2026-12-11T10:00:00"), 30)).toBe(false);
    expect(departureDue(depart, ist("2026-12-11T09:45:00"), null)).toBe(false);
  });
  it("asks a question a little after the moment, and stops asking once it is stale", () => {
    const start = ist("2026-12-11T11:00:00");
    expect(questionDue(start, new Date(start.getTime() + (QUESTION_DELAY_MIN - 1) * MIN))).toBe(false);
    expect(questionDue(start, new Date(start.getTime() + QUESTION_DELAY_MIN * MIN))).toBe(true);
    expect(questionDue(start, new Date(start.getTime() + (QUESTION_DELAY_MIN + QUESTION_STALE_MIN) * MIN))).toBe(false);
  });
  it("keys each reminder so it goes out once, and again only if the time changes", () => {
    expect(reminderKey.morning("u1", "2026-12-11")).toBe("morning:u1:2026-12-11");
    expect(reminderKey.departure("p1", ist("2026-12-11T10:00:00"))).not.toBe(reminderKey.departure("p1", ist("2026-12-11T10:15:00")));
    expect(reminderKey.start("p1", "u1", ist("2026-12-11T10:00:00"))).not.toBe(reminderKey.start("p1", "u2", ist("2026-12-11T10:00:00")));
  });
});
