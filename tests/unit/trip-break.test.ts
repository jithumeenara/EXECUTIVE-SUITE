import { describe, expect, it } from "vitest";
import { breakShort, leaveWithBreak, longestFree, takeBreak, undoBreak, thereAt, type Break } from "@/lib/trip-break";

const t = (h: string) => new Date(`2027-01-04T${h}:00+05:30`);
const b = (minutes: number | null, x: Partial<Break> = {}): Break => ({ minutes, kind: minutes ? "meal" : null, onWay: true, taken: null, until: null, ...x });

describe("a planned break", () => {
  it("comes off the time to leave", () => expect(leaveWithBreak(t("13:05"), b(30), t("12:00"))).toEqual(t("12:35")));
  it("never before the one before it ends", () => expect(leaveWithBreak(t("13:05"), b(60), t("12:30"))).toEqual(t("12:30")));
  it("when the time to leave is before that already, it stays", () => expect(leaveWithBreak(t("13:05"), b(60), t("13:20"))).toEqual(t("13:05")));
  it("eaten before leaving: the time to leave stays", () => expect(leaveWithBreak(t("13:05"), b(30, { onWay: false }), t("12:00"))).toEqual(t("13:05")));
  it("an unknown time stays unknown; the first programme has nothing before it", () => {
    expect(leaveWithBreak(null, b(30), null)).toBeNull();
    expect(leaveWithBreak(t("08:00"), b(30), null)).toEqual(t("07:30"));
  });
  it("says what is missing, at most the break itself", () => {
    expect(breakShort(b(30), 60, 40)).toBe(10);
    expect(breakShort(b(30), 90, 40)).toBe(0);
    expect(breakShort(b(30), 20, 40)).toBe(30);
    expect(breakShort(b(30), null, 40)).toBe(0);
    expect(breakShort(b(30, { taken: 30 }), 20, 40)).toBe(0);
  });
});

describe("a break really taken", () => {
  it("the first in place of the planned one, a second one adds, none while one goes on", () => {
    const one = takeBreak(b(30), 45, t("13:00"))!;
    expect(one).toEqual({ taken: 45, until: t("13:45") });
    expect(takeBreak(one, 15, t("13:30"))).toBeNull();
    expect(takeBreak(one, 15, t("14:00"))).toEqual({ taken: 60, until: t("14:15") });
  });
  it("taken back: the ones before it stay", () => {
    expect(undoBreak({ taken: 45 }, 15, t("12:20"))).toEqual({ taken: 30, until: t("12:20") });
    expect(undoBreak({ taken: 15 }, 15, t("12:20"))).toBeNull();
    expect(undoBreak({ taken: 15 }, null, t("12:20"))).toBeNull();
  });
  it("counts for when they are there", () => expect(thereAt(t("13:00"), 40, 45)).toEqual(t("14:25")));
});

it("free time in one piece", () => {
  const [a, z] = [+t("12:30"), +t("14:30")];
  expect(longestFree(a, z, [])).toBe(120);
  expect(longestFree(a, z, [[+t("12:00"), +t("13:10")], [+t("13:35"), +t("15:00")]])).toBe(25);
  expect(longestFree(a, z, [[+t("12:00"), +t("15:00")], [+t("12:40"), +t("12:50")]])).toBe(0);
});
