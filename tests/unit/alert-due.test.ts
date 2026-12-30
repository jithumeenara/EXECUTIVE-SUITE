import { describe, expect, it } from "vitest";
import { nextRound, truthOf, mayAnswer } from "@/lib/alerts";
import { at, dueForDone, dueForFund, dueForOver, dueForPaper, dueForPromise, dueForTrip, dueForWork, dueWeekly, truths, type DueWork } from "@/lib/alert-due";
import type { Move } from "@/lib/work-rules";

const NONE = { decisionDays: null, completionDays: null, noPaymentDays: null };
const move = (id: string, onDay: string, mark: string | null = null, added = 0): Move => ({ id, onDay, added, stage: { id: `s-${id}`, name: "Tender", alertDays: 7, mark }, officer: null }) as unknown as Move;
const work = (x: Partial<DueWork>): DueWork => ({ id: "w", name: "Road", moves: [], hold: null, spent: 0, followUpOn: null, ahead: [], ...x });
const today = "2026-12-14"; // a Monday
const nine = at(today, "09:00");

describe("files that do not move", () => {
  const m = move("m1", "2026-12-01");
  const hold = { state: "ask", move: m, days: 13, limit: 7 } as unknown as DueWork["hold"];
  it("asks once for a move, and again with the added days", () => {
    const [d] = dueForWork(work({ moves: [m], hold }), today, nine, [], NONE);
    expect(d).toMatchObject({ key: "fileStuck:m1:0", kind: "fileStuck", sendFrom: at(today, "08:00") });
    const m2 = move("m1", "2026-12-01", null, 5);
    const [still] = dueForWork(work({ moves: [m2], hold: { ...hold!, move: m2 } as DueWork["hold"] }), today, nine, [], NONE);
    expect(still).toMatchObject({ key: "fileStill:m1:5", kind: "fileStill" });
  });
  it("says nothing about a file that is on time", () => {
    expect(dueForWork(work({ moves: [m], hold: { ...hold!, state: "next" } as DueWork["hold"] }), today, nine, [], NONE)).toEqual([]);
  });
});

describe("dates", () => {
  const ahead = (on: string) => work({ moves: [move("m1", "2026-12-01")], ahead: [{ stageId: "s9", name: "Agreement", on }] });
  it("from three days before to a week after", () => {
    expect(dueForWork(ahead("2026-12-18"), today, nine, [], NONE)).toHaveLength(0);
    expect(dueForWork(ahead("2026-12-17"), today, nine, [], NONE)).toHaveLength(1);
    expect(dueForWork(ahead("2026-12-07"), today, nine, [], NONE)).toHaveLength(1);
    expect(dueForWork(ahead("2026-12-06"), today, nine, [], NONE)).toHaveLength(0);
  });
  it("rests under the election code of conduct", () => {
    expect(dueForWork(ahead("2026-12-15"), today, nine, [{ from: "2026-12-10", to: "2026-12-20" }] as never, NONE)).toHaveLength(0);
  });
  it("no payment only when it is switched on, and not once money was paid", () => {
    const w = work({ moves: [move("m1", "2026-09-01", "sanction")] });
    expect(dueForWork(w, today, nine, [], NONE)).toHaveLength(0);
    const limits = { ...NONE, noPaymentDays: 100 };
    expect(dueForWork(w, today, nine, [], limits)[0].facts).toMatchObject({ what: "payment", days: 104 });
    expect(dueForWork({ ...w, spent: 5 }, today, nine, [], limits)).toHaveLength(0);
  });
});

describe("funds", () => {
  const f = { id: "f", name: "Fund", fy: 2026, limit: 100, used: 85, left: 15 };
  it("80 percent, then over, and the year's end once a month", () => {
    expect(dueForFund(f, today, nine).map((d) => d.key)).toEqual(["fundUsed:f:2026:80"]);
    expect(dueForFund({ ...f, left: -5 }, today, nine)[0].key).toBe("fundUsed:f:2026:over");
    expect(dueForFund({ ...f, left: 90 }, "2027-01-20", at("2027-01-20", "09:00")).map((d) => d.key)).toEqual(["yearEnd:f:2027-01"]);
    expect(dueForFund({ ...f, limit: null, left: null }, today, nine)).toEqual([]);
  });
  it("answering for one month holds for the next month too", () => {
    expect(truthOf("yearEnd:f:2027-01#2")).toBe("yearEnd:f");
    expect(truths(dueForFund({ ...f, left: 90 }, "2027-01-20", nine)).has("yearEnd:f")).toBe(true);
  });
});

describe("left yet?", () => {
  const t = { programmeId: "p", title: "X", private: false, place: null, startsAt: at(today, "12:00"), endsAt: at(today, "13:00"), leaveBy: at(today, "11:00"), noTravel: false, departed: false, leg: null };
  const when = (hhmm: string, x = {}) => dueForTrip({ ...t, ...x }, at(today, hhmm), 15);
  it("15 minutes before the time to leave, not after they left", () => {
    expect(when("10:44")).toBeNull();
    expect(when("10:45")?.fresh).toBe(true);
    expect(when("10:50", { departed: true })?.kind).toBe("arrivedYet");
    expect(when("10:50", { arrived: true })).toBeNull();
    expect(when("10:50", { noTravel: true })).toBeNull();
  });
  it("after a private programme it is asked at the same time, but the time to leave is not told", () => {
    expect(when("10:44", { leaveHidden: true })).toBeNull();
    expect(when("10:45", { leaveHidden: true })?.facts).toMatchObject({ leaveBy: null });
    expect(when("10:45")?.facts.leaveBy).toBe(at(today, "11:00").toISOString());
  });
  it("becomes \"arrived?\" at the time to be there, for an hour", () => {
    expect(when("11:59")?.kind).toBe("leftYet");
    expect(when("12:00")).toMatchObject({ kind: "arrivedYet", fresh: true, sendFrom: at(today, "12:00"), facts: { onTime: true } });
    expect(when("13:01")?.fresh).toBe(false);
    expect(when("15:01")).toBeNull();
  });
  it("arrived? waits for those who left late, and for more time that was asked for", () => {
    const late = when("11:55", { departed: true, departedAt: at(today, "11:50"), minutes: 40 });
    expect(late).toMatchObject({ kind: "arrivedYet", sendFrom: at(today, "12:30"), facts: { onTime: false } });
    expect(when("12:05", { minutes: 40, open: { left: true, leftAgain: at(today, "12:10") } })?.kind).toBe("leftYet");
    expect(when("12:51", { minutes: 40, open: { left: true, leftAgain: at(today, "12:10") } })?.kind).toBe("arrivedYet");
    // Put off: still true, though asked later.
    expect(when("11:30", { open: { arrived: true } })?.kind).toBe("arrivedYet");
  });
  it("arrived? after a flight: at its landing", () => {
    const leg = { mode: "flight", departsAt: at(today, "11:30") };
    expect(when("11:40", { leg, departed: true, departedAt: at(today, "09:00"), minutes: 0, landing: at(today, "12:20") })?.sendFrom).toEqual(at(today, "12:20"));
  });
  it("a flight: two and a half hours before", () => {
    const leg = { mode: "flight", departsAt: at(today, "11:30") };
    expect(when("08:59", { leg })).toBeNull();
    expect(when("09:00", { leg })?.facts).toMatchObject({ leg: "flight", leaveBy: null });
  });
});

describe("left from there?", () => {
  const p = { programmeId: "p", title: "X", private: false, place: null, startsAt: at(today, "12:00"), endsAt: at(today, "13:00"), arrivedAt: null, over: false, open: false, onTheWay: false, nextAsk: null };
  const when = (hhmm: string, x: Partial<typeof p> | object = {}) => dueForOver({ ...p, ...x }, at(today, hhmm));
  it("at its end, once, for two hours", () => {
    expect(when("12:59")).toBeNull();
    expect(when("13:00")?.fresh).toBe(true);
    expect(when("14:01")?.fresh).toBe(false);
    expect(when("15:00")).toBeNull();
    expect(when("13:10", { over: true })).toBeNull();
  });
  it("not when the next programme asks the same, nor before they were there for a while", () => {
    expect(when("13:00", { nextAsk: at(today, "14:00").getTime() })).toBeNull();
    expect(when("13:00", { nextAsk: at(today, "14:31").getTime() })).not.toBeNull();
    expect(when("13:00", { nextAsk: 0 })).toBeNull();
    expect(when("13:00", { onTheWay: true })).toBeNull();
    expect(when("13:10", { arrivedAt: at(today, "12:50") })).toBeNull();
    expect(when("13:20", { arrivedAt: at(today, "12:50") })).not.toBeNull();
  });
  it("one that was put off stays open", () => expect(when("13:10", { endsAt: at(today, "13:30"), open: true })).not.toBeNull());
});

it("a paper or licence: once at 30 days, once at 7, not when it is over", () => {
  const p = { id: "x", paper: "insurance", label: null, vehicle: "Innova", person: null, vehicleId: "v", personId: null, driverId: "d" };
  const due = (on: string) => dueForPaper({ ...p, on }, today, nine);
  expect(due("2027-01-14")).toBeNull();
  expect(due("2027-01-13")).toMatchObject({ key: "paperEnds:x:2027-01-13:30", sendFrom: at(today, "08:00") });
  expect(due("2026-12-22")?.key).toBe("paperEnds:x:2026-12-22:30");
  expect(due("2026-12-21")?.key).toBe("paperEnds:x:2026-12-21:7");
  expect(due("2026-12-14")?.key).toBe("paperEnds:x:2026-12-14:7");
  expect(due("2026-12-13")).toBeNull();
});

it("a promise: the evening before, not after its day", () => {
  const p = { id: "t", text: "Call", dueOn: "2026-12-15" };
  expect(dueForPromise(p, today, at(today, "17:59"))).toBeNull();
  expect(dueForPromise(p, today, at(today, "18:00"))?.key).toBe("promise:t:2026-12-15");
  expect(dueForPromise(p, "2026-12-16", at("2026-12-16", "09:00"))).toBeNull();
});

it("the week: Mondays only", () => {
  expect(dueWeekly(today, {})?.key).toBe("weekly:2026-12-14");
  expect(dueWeekly("2026-12-15", {})).toBeNull();
});

it("rounds and answers", () => {
  expect(nextRound("a:b")).toBe("a:b#1");
  expect(nextRound("a:b#9")).toBe("a:b#10");
  expect(mayAnswer("fileStuck", { type: "left" })).toBe(false);
  expect(mayAnswer("leftYet", { type: "arrived" })).toBe(false);
  expect(mayAnswer("overYet", { type: "left" })).toBe(true);
  expect(mayAnswer("paperEnds", { type: "later", value: 5 })).toBe(false);
  expect(mayAnswer("leftYet", { type: "later", value: 721 })).toBe(false);
  expect(mayAnswer("leftYet", { type: "later", value: 720 })).toBe(true);
  expect(mayAnswer("weekly", { type: "later", value: 1 })).toBe(false);
  expect(mayAnswer("workDone", { type: "later", value: 0 })).toBe(false);
});

it("ticked done: told once for each tick, for a day, without the name of a private programme", () => {
  const doneAt = at("2026-12-14", "10:00");
  const p = { id: "t", text: "Books", doneAt, by: "Biju", programme: { id: "p", title: "Family matter", private: false, on: "2026-12-10" } };
  const d = dueForDone(p);
  expect(d).toMatchObject({ kind: "taskDone", todoId: "t", sendFrom: doneAt, facts: { at: "Family matter", on: "2026-12-10", by: "Biju" } });
  expect(d.programmeId).toBeUndefined();
  expect(d.expiresAt).toEqual(at("2026-12-15", "10:00"));
  expect(dueForDone({ ...p, doneAt: at("2026-12-14", "11:00") }).key).not.toBe(d.key);
  expect(JSON.stringify(dueForDone({ ...p, programme: { ...p.programme, private: true } }))).not.toContain("Family matter");
});
