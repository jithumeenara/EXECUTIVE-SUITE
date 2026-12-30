import { describe, expect, it } from "vitest";
import { categoryStages, makeRoom, planMode, slotsBefore, stagesAhead, workStages, type StageRow } from "@/lib/stage-list";

const s = (id: string, position: number, mark: string | null = null, usual = true): StageRow => ({ id, name: id, position, mark, usual });
const all = [s("rec", 0, "recommend"), s("est", 1), s("tender", 2), s("medical", 3, null, false), s("done", 4, "finished"), s("bill", 5, "billPassed")];
const ids = (l: StageRow[]) => l.map((x) => x.id);

describe("a category's stages", () => {
  it("the usual ones, without those kept for some categories", () => {
    expect(ids(categoryStages(all, []))).toEqual(["rec", "est", "tender", "done", "bill"]);
  });
  it("its own list in its own order; marked stages are always in it", () => {
    expect(ids(categoryStages(all, ["medical", "est"]))).toEqual(["rec", "medical", "est", "done", "bill"]);
    expect(ids(categoryStages(all, ["rec", "tender", "est", "done", "bill"]))).toEqual(["rec", "tender", "est", "done", "bill"]);
  });
  it("a stage switched off or gone is left out", () => {
    expect(ids(categoryStages(all, ["gone", "rec", "est", "done", "bill"]))).toEqual(["rec", "est", "done", "bill"]);
  });
});

describe("one work's stages", () => {
  it("skips and adds for itself; a marked stage cannot be skipped", () => {
    const plan = [{ stageId: "est", mode: "skipped" }, { stageId: "bill", mode: "skipped" }, { stageId: "medical", mode: "added" }];
    expect(ids(workStages(all, [], plan))).toEqual(["rec", "tender", "medical", "done", "bill"]);
  });
  it("an added stage already in the list is there once", () => {
    expect(ids(workStages(all, [], [{ stageId: "est", mode: "added" }]))).toEqual(["rec", "est", "tender", "done", "bill"]);
  });
  it("what is kept for a stage", () => {
    expect([planMode(true, true), planMode(false, true), planMode(true, false), planMode(false, false)]).toEqual(["usual", "added", "skipped", null]);
  });
});

describe("stages still to come", () => {
  const list = categoryStages(all, []);
  it("after the current one, without those it has been at", () => {
    expect(ids(stagesAhead(list, "est", new Set(["rec", "est", "tender"])))).toEqual(["done", "bill"]);
    expect(ids(stagesAhead(list, null, new Set()))).toEqual(ids(list));
  });
  it("a stage added behind the file is still shown, first", () => {
    const own = workStages(all, [], [{ stageId: "medical", mode: "added" }]);
    expect(ids(stagesAhead(own, "done", new Set(["rec", "done"]), 4, new Set(["medical"])))).toEqual(["medical", "bill"]);
  });
  it("a current stage no longer in the list: by its place in Settings", () => {
    expect(ids(stagesAhead(list, "medical", new Set(["medical"]), 3))).toEqual(["done", "bill"]);
  });
});

describe("a new stage from a work's page", () => {
  /** What the list is once it stands there, for all works and for one. */
  const put = (rows: StageRow[], before: string | null, usual: boolean) => {
    const { at, moved } = makeRoom(rows, before);
    const now = rows.map((r) => ({ ...r, position: moved.find((m) => m.id === r.id)?.position ?? r.position }));
    return ids(workStages([...now, s("new", at, null, usual)], [], usual ? [] : [{ stageId: "new", mode: "added" }]));
  };
  it("stands right before the chosen one, or at the end", () => {
    for (const usual of [true, false]) {
      expect(put(all, "tender", usual)).toEqual(["rec", "est", "new", "tender", "done", "bill"]);
      expect(put(all, "rec", usual)).toEqual(["new", "rec", "est", "tender", "done", "bill"]);
      expect(put(all, null, usual)).toEqual(["rec", "est", "tender", "done", "bill", "new"]);
    }
  });
  it("also when two stages have the same number", () => {
    const same = [s("a", 0), s("b", 0), s("c", 0)];
    expect(put(same, "b", true)).toEqual(["a", "new", "b", "c"]);
  });
  it("a category's own order: only the places where it really comes out", () => {
    const list = categoryStages(all, ["rec", "tender", "est", "done", "bill"]);
    expect(ids(slotsBefore(list, list))).toEqual(["rec", "tender", "done", "bill"]);
    expect(ids(slotsBefore(categoryStages(all, []), categoryStages(all, [])))).toEqual(["rec", "est", "tender", "done", "bill"]);
  });
});
