import { describe, expect, it } from "vitest";
import { summariseDay, type SummaryProgramme } from "@/lib/day-summary";

const at = (hhmm: string) => new Date(`2026-12-10T${hhmm}:00+05:30`);
const p = (id: string, start: string, end: string, status: SummaryProgramme["status"], events: [SummaryProgramme["status"], string][] = [], expectedEnd?: string): SummaryProgramme => ({
  id,
  title: id,
  officialStart: at(start),
  officialEnd: at(end),
  expectedEnd: expectedEnd ? at(expectedEnd) : null,
  status,
  events: events.map(([toStatus, t]) => ({ toStatus, createdAt: at(t) })),
});

describe("summariseDay", () => {
  it("works out outcomes, actual times, extensions and late starts", () => {
    const s = summariseDay(
      [
        p("late", "11:00", "12:00", "COMPLETED", [["ONGOING", "11:20"], ["COMPLETED", "12:40"]], "12:30"),
        p("ontime", "09:00", "10:00", "COMPLETED", [["ONGOING", "09:00"], ["COMPLETED", "10:00"]]),
        p("missed", "13:00", "14:00", "CONFIRMED"),
        p("off", "15:00", "16:00", "CANCELLED"),
        p("later", "20:00", "21:00", "PLANNED"),
      ],
      at("18:00"),
    );
    expect(s.rows.map((r) => [r.id, r.outcome])).toEqual([
      ["ontime", "completed"],
      ["late", "completed"],
      ["missed", "missed"],
      ["off", "cancelled"],
      ["later", "upcoming"],
    ]);
    const late = s.rows.find((r) => r.id === "late")!;
    expect(late.lateStartMinutes).toBe(20);
    expect(late.extendedMinutes).toBe(30);
    expect(late.actualEnd).toEqual(at("12:40"));
    expect(s.totals).toEqual({ completed: 2, missed: 1, cancelledOrPostponed: 1, extended: 1, extendedMinutes: 30, lateStarts: 1 });
  });

  it("a programme only said to be over has no known start, and is not a late start", () => {
    const s = summariseDay([p("said", "09:00", "10:00", "COMPLETED", [["ONGOING", "09:57"], ["COMPLETED", "09:57"]])], at("18:00"));
    expect(s.rows[0]).toMatchObject({ actualStart: null, actualEnd: at("09:57"), lateStartMinutes: 0 });
    expect(s.totals.lateStarts).toBe(0);
  });
});
