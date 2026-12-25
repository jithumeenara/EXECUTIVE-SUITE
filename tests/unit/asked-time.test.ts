import { expect, test } from "vitest";
import { dueForFund, dueForTrip } from "@/lib/alert-due";
import { markAs, nextByDue } from "@/lib/programme-rules";
import { mayMark } from "@/lib/trip-rules";

// What the review of 25 Dec 2026 found: the asked time and the period of a fund count everywhere.
const at = (hhmm: string) => new Date(`2026-12-24T${hhmm}:00+05:30`);
const trip = { programmeId: "p", title: "T", private: false, place: null, startsAt: at("10:00"), endsAt: at("13:00"), leaveBy: null, noTravel: false, departed: false, leg: null };

test("another asked time asks 'left yet?' anew", () => {
  const first = dueForTrip(trip, at("09:40"), 30)!;
  const later = dueForTrip({ ...trip, reachAt: at("12:00") }, at("11:40"), 30)!;
  expect(later.key).not.toBe(first.key);
});

test("a fund whose amount covers another length of time alerts anew; a yearly one keeps its key", () => {
  const f = { id: "f", name: "F", fy: 2026, limit: 100, used: 90, left: 10 };
  const now = at("12:00");
  const key = (span: number) => dueForFund({ ...f, span }, "2026-06-24", now)[0].key;
  expect(key(1)).toBe("fundUsed:f:2026:80");
  expect(new Set([key(1), key(2), key(3)]).size).toBe(3);
});

test("a trip may be marked from 12 hours before the asked time", () => {
  const p = { startsAt: at("18:00"), reachAt: at("12:00"), endsAt: at("19:00"), status: "planned" };
  expect(mayMark("left", null, p, at("04:45"))).toEqual({ ok: true });
  expect(mayMark("left", null, { ...p, reachAt: null }, at("04:45"))).toEqual({ ok: false, say: "tripTooEarly" });
});

test("on now from the asked time: attended may be marked, and 'no' is not a cancellation", () => {
  const p = { status: "planned", startsAt: at("10:00"), reachAt: at("08:00"), endsAt: at("11:00") };
  expect(markAs("attended", p, at("09:00"))).toEqual({ ok: true, status: "attended" });
  expect(markAs("missed", p, at("09:00"))).toEqual({ ok: true, status: "missed" });
  expect(markAs("missed", p, at("07:00"))).toEqual({ ok: true, status: "cancelled" });
});

test("the next programme is the one to be at first, not the one that starts first", () => {
  const a = { id: "a", startsAt: at("14:00"), reachAt: null };
  const b = { id: "b", startsAt: at("15:00"), reachAt: at("11:00") };
  const c = { id: "c", startsAt: at("08:00"), reachAt: at("12:30") };
  expect(nextByDue([c, a, b], at("09:00"))?.id).toBe("b");
  expect(nextByDue([c, a, b], at("11:30"))?.id).toBe("c");
  expect(nextByDue([], at("09:00"))).toBeNull();
});
