import { describe, expect, it } from "vitest";
import { byNeed, currentMove, daysBetween, electionDaysIn, holdOf, isClosed, STARTING_STAGES, STAGE_MARKS, type Move } from "@/lib/work-rules";

const stage = (alertDays = 6, mark: Move["stage"]["mark"] = null) => ({ id: `s${alertDays}${mark}`, name: "Stage", alertDays, mark });
const move = (onDay: string, over: Partial<Move> = {}): Move => ({ id: onDay, onDay, createdAt: 0, stage: stage(), officer: null, added: 0, ...over });

describe("days", () => {
  it("counts whole days", () => {
    expect(daysBetween("2026-12-16", "2026-12-24")).toBe(8);
    expect(daysBetween("2026-12-24", "2026-12-24")).toBe(0);
    expect(daysBetween("2026-12-25", "2026-12-24")).toBe(0);
    expect(daysBetween("2027-02-27", "2027-03-01")).toBe(2);
  });
  it("election days inside a hold, each once, overlaps too", () => {
    const p = [{ from: "2026-12-18", to: "2026-12-20" }, { from: "2026-12-20", to: "2026-12-21" }];
    expect(electionDaysIn("2026-12-16", "2026-12-24", p)).toBe(4);
    expect(electionDaysIn("2026-12-16", "2026-12-19", p)).toBe(2);
    expect(electionDaysIn("2026-12-22", "2026-12-24", p)).toBe(0);
  });
});

describe("the hold", () => {
  it("Meenara: at sanction for 8 days, 6 allowed: stuck", () => {
    const h = holdOf([move("2026-11-13"), move("2026-12-16")], "2026-12-24", []);
    expect(h).toMatchObject({ days: 8, limit: 6, until: "2026-12-22", state: "ask" });
    expect(h?.move.onDay).toBe("2026-12-16");
  });
  it("the count starts again on every move; the newest move wins, the same day by time", () => {
    const a = move("2026-12-20", { id: "a", createdAt: 1 });
    const b = move("2026-12-20", { id: "b", createdAt: 2 });
    expect(currentMove([b, a])?.id).toBe("b");
    expect(holdOf([move("2026-11-01"), a], "2026-12-24", [])?.state).toBe("next");
  });
  it("added days lengthen only this hold", () => {
    expect(holdOf([move("2026-12-16", { added: 3 })], "2026-12-24", [])).toMatchObject({ limit: 9, until: "2026-12-25", state: "next" });
  });
  it("election days are not counted and push the last day on; no stuck alert during the period", () => {
    const election = [{ from: "2026-12-18", to: "2026-12-21" }];
    expect(holdOf([move("2026-12-16")], "2026-12-24", election)).toMatchObject({ days: 4, until: "2026-12-26", state: "next" });
    expect(holdOf([move("2026-12-01")], "2026-12-20", election)?.state).toBe("next");
  });
  it("finished or bill passed is green; only bill passed closes the money", () => {
    const fin = holdOf([move("2026-01-01", { stage: stage(6, "finished") })], "2026-12-24", []);
    expect(fin?.state).toBe("done");
    expect(isClosed(fin!.move)).toBe(false);
    expect(isClosed(move("2026-01-01", { stage: stage(0, "billPassed") }))).toBe(true);
  });
  it("a period written by mistake for 900 years, or a move dated in the year 100, is still quick", () => {
    const long = [{ from: "2026-12-01", to: "2926-12-31" }];
    const started = performance.now();
    for (let i = 0; i < 50; i++) {
      holdOf([move("2026-12-02")], "2026-12-24", long);
      holdOf([move("0100-01-01")], "2026-12-24", []);
    }
    expect(performance.now() - started).toBeLessThan(200);
    expect(holdOf([move("2026-12-02")], "2026-12-24", long)).toMatchObject({ days: 0, until: "2927-01-06", state: "next" });
  });
  it("several periods, overlapping and side by side, push the last day on once each", () => {
    const p = [{ from: "2026-12-20", to: "2026-12-21" }, { from: "2026-12-18", to: "2026-12-20" }, { from: "2026-12-22", to: "2026-12-22" }, { from: "2026-12-30", to: "2027-01-02" }];
    // 6 days from 16 Dec: 17, then 18–22 are election days, then 23, 24, 25, 26, 27.
    expect(holdOf([move("2026-12-16")], "2026-12-24", p)).toMatchObject({ days: 3, until: "2026-12-27" });
    // 12 days: 17, 23–29 (7), then 30 Dec – 2 Jan skipped, 3–6 Jan.
    expect(holdOf([move("2026-12-16", { added: 6 })], "2026-12-24", p)?.until).toBe("2027-01-06");
    expect(electionDaysIn("2026-12-16", "2027-01-10", p)).toBe(9);
  });
  it("no move yet: no hold", () => {
    expect(holdOf([], "2026-12-24", [])).toBeNull();
  });
});

describe("order", () => {
  it("stuck first, then moving, then finished; longest held first", () => {
    const w = (id: string, m: Move) => ({ id, hold: holdOf([m], "2026-12-24", []) });
    const list = byNeed([w("done", move("2026-01-01", { stage: stage(6, "finished") })), w("moving", move("2026-12-22")), w("stuck2", move("2026-12-10")), w("stuck1", move("2026-11-01")), { id: "none", hold: null }]);
    expect(list.map((x) => x.id)).toEqual(["stuck1", "stuck2", "moving", "none", "done"]);
  });
});

describe("starting stages", () => {
  it("nine, each fixed mark exactly once, bill passed last", () => {
    expect(STARTING_STAGES).toHaveLength(9);
    for (const m of STAGE_MARKS) expect(STARTING_STAGES.filter((s) => s.mark === m)).toHaveLength(1);
    expect(STARTING_STAGES.at(-1)?.mark).toBe("billPassed");
  });
});
