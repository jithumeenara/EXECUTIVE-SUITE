import { describe, expect, it } from "vitest";
import { AT_RISK_MIN_LATE, atRiskKey, atRiskProgrammes, escalationKey, isNearTerm, oneLine, taskReminderKey, tasksDueSoon, unmarkedProgrammes } from "@/lib/schedule-alerts";
import { agoText, workerState } from "@/lib/worker-status";

const NOW = new Date("2026-12-11T04:30:00Z"); // 10:00 IST
const at = (min: number) => new Date(NOW.getTime() + min * 60_000);

describe("isNearTerm", () => {
  it("announces changes from an hour ago to 48 hours ahead (old or new start)", () => {
    expect(isNearTerm([at(30)], NOW)).toBe(true);
    expect(isNearTerm([at(-59)], NOW)).toBe(true);
    expect(isNearTerm([at(-61)], NOW)).toBe(false);
    expect(isNearTerm([at(48 * 60 + 1)], NOW)).toBe(false);
    // Moved from next week into tomorrow, or from tomorrow to next week: both announced.
    expect(isNearTerm([at(7 * 24 * 60), at(24 * 60)], NOW)).toBe(true);
    expect(isNearTerm([at(24 * 60), at(7 * 24 * 60)], NOW)).toBe(true);
    expect(isNearTerm([null, undefined], NOW)).toBe(false);
  });
});

describe("atRiskProgrammes", () => {
  const programmes = [
    { id: "a", title: "Harbour visit", start: at(-60), status: "ONGOING" },
    { id: "b", title: "Public meeting", start: at(120), status: "CONFIRMED" },
    { id: "c", title: "Late but far", start: at(5 * 60), status: "PLANNED" },
    { id: "d", title: "Slightly late", start: at(60), status: "PLANNED" },
    { id: "e", title: "Cancelled", start: at(60), status: "CANCELLED" },
  ];
  const forecast = {
    a: { start: at(-60), lateMinutes: 0, causeId: null },
    b: { start: at(160), lateMinutes: 40, causeId: "a" },
    c: { start: at(5 * 60 + 40), lateMinutes: 40, causeId: "a" },
    d: { start: at(65), lateMinutes: 5, causeId: "a" },
    e: { start: at(100), lateMinutes: 40, causeId: "a" },
  };

  it("lists programmes not yet started, within 4 hours, at least 10 minutes late", () => {
    const out = atRiskProgrammes({ programmes, forecast }, NOW, new Set(["a", "b", "c", "d", "e"]));
    expect(out).toEqual([{ id: "b", title: "Public meeting", start: at(120), expectedStart: at(160), lateMinutes: 40, causeTitle: "Harbour visit" }]);
  });

  it("never names a private programme as the cause: a hidden or busy meeting running over stays unnamed", () => {
    const out = atRiskProgrammes({ programmes, forecast }, NOW, new Set(["b", "c", "d", "e"]));
    expect(out.map((r) => r.causeTitle)).toEqual([null]);
  });

  it("alerts again only when the delay grows by another 30 minutes", () => {
    const base = { id: "b", start: at(120) };
    expect(atRiskKey({ ...base, lateMinutes: AT_RISK_MIN_LATE })).toBe(atRiskKey({ ...base, lateMinutes: 39 }));
    expect(atRiskKey({ ...base, lateMinutes: 40 })).not.toBe(atRiskKey({ ...base, lateMinutes: 39 }));
    // A new official start is a new slot.
    expect(atRiskKey({ id: "b", start: at(150), lateMinutes: 15 })).not.toBe(atRiskKey({ ...base, lateMinutes: 15 }));
  });
});

describe("worker status", () => {
  it("is running until three minutes without a heartbeat", () => {
    expect(workerState(null, NOW)).toBe("never");
    expect(workerState(at(-2), NOW)).toBe("running");
    expect(workerState(at(-4), NOW)).toBe("stopped");
  });

  it("says how long ago", () => {
    expect(agoText(new Date(NOW.getTime() - 12_000), NOW)).toBe("12 s ago");
    expect(agoText(at(-5), NOW)).toBe("5 min ago");
    expect(agoText(at(-180), NOW)).toBe("3 h ago");
    expect(agoText(at(-3 * 24 * 60), NOW)).toBe("3 days ago");
  });
});

describe("oneLine", () => {
  it("keeps titles to one plain line (no fake lines or links in Telegram)", () => {
    expect(oneLine("Visit\nhttps://evil.example")).toBe("Visit https://evil.example");
    expect(oneLine("A\u2028B\u202EC  \t D")).toBe("A B C D");
  });
});

describe("escalation of unmarked programmes", () => {
  it("from 30 minutes after the start, up to 2 hours, only if nobody marked it", () => {
    const list = [
      { id: "a", start: at(-29), status: "CONFIRMED" },
      { id: "b", start: at(-30), status: "CONFIRMED" },
      { id: "c", start: at(-60), status: "ONGOING" },
      { id: "d", start: at(-60), status: "DRAFT" },
      { id: "e", start: at(-3 * 60), status: "PLANNED" },
      { id: "f", start: at(-90), status: "EN_ROUTE" },
    ];
    expect(unmarkedProgrammes(list, NOW).map((p) => p.id)).toEqual(["b", "f"]);
    expect(escalationKey({ id: "b", start: at(-30) })).not.toBe(escalationKey({ id: "b", start: at(-20) }));
  });

  it("counts from the forecast start while an earlier programme runs over", () => {
    const list = [
      // Official start 60 min ago, but the previous programme ran over: expected 20 min ago.
      { id: "late", start: at(-60), expectedStart: at(-20), status: "CONFIRMED" },
      // Expected 40 min ago: escalated.
      { id: "later", start: at(-3 * 60), expectedStart: at(-40), status: "CONFIRMED" },
      // A forecast earlier than the official start is ignored.
      { id: "early", start: at(-35), expectedStart: at(-50), status: "PLANNED" },
    ];
    expect(unmarkedProgrammes(list, NOW).map((p) => p.id)).toEqual(["later", "early"]);
  });
});

describe("task reminders", () => {
  it("30 minutes before the due time, for open tasks with an assignee", () => {
    const t = (id: string, due: number | null, status = "OPEN", assigneeId: string | null = "u") => ({ id, dueAt: due === null ? null : at(due), status, assigneeId });
    const list = [t("a", 31), t("b", 30), t("c", 0), t("d", -6), t("e", 10, "DONE"), t("f", 10, "OPEN", null), t("g", null)];
    expect(tasksDueSoon(list, NOW).map((x) => x.id)).toEqual(["b", "c"]);
    // A new due time is a new reminder.
    expect(taskReminderKey({ id: "a", dueAt: at(10), assigneeId: "u" })).not.toBe(taskReminderKey({ id: "a", dueAt: at(20), assigneeId: "u" }));
    // Handed to someone else with the same due time: the new assignee is told too.
    expect(taskReminderKey({ id: "a", dueAt: at(10), assigneeId: "u" })).not.toBe(taskReminderKey({ id: "a", dueAt: at(10), assigneeId: "v" }));
  });
});
