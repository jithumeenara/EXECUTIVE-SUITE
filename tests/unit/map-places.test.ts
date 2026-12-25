import { describe, expect, it } from "vitest";
import { FIRST_FILTER, groupPlaces, pinsOf, shownPlaces, yearsOf, type MapProgramme, type MapWork, type PlaceRow } from "@/lib/map-places";

const row = (id: string, name: string, latitude: number | null = null, longitude: number | null = null): PlaceRow => ({ id, name, latitude, longitude, updatedAt: "2026-12-01T00:00:00.000Z" });
const prog = (id: string, placeId: string, date: string, status: "done" | "next" = "done", kind = "official"): MapProgramme => ({ id, placeId, title: id, date, kind, status, file: false });
const work = (id: string, place: string | null, latitude: number | null = null, longitude: number | null = null): MapWork => ({ id, name: `Work ${id}`, place, latitude, longitude });

const rows = [row("a", "Kollam", 8.8932, 76.6141), row("b", "Kollam town hall", 8.89321, 76.61409), row("c", "kollam "), row("d", "Chavara", 8.99, 76.53), row("e", "Library")];

describe("places of the map", () => {
  it("joins the same spot, and the same name without a position", () => {
    const g = groupPlaces(rows, [prog("p1", "a", "2026-12-24"), prog("p2", "b", "2026-12-21"), prog("p3", "c", "2025-05-05")], []);
    expect(g).toHaveLength(3);
    expect(g[0].rows.map((r) => r.id).sort()).toEqual(["a", "b", "c"]);
    expect(g[0].programmes.map((p) => p.id)).toEqual(["p1", "p2", "p3"]);
  });

  it("puts a work at its own spot, else with the place of its name, else on its own", () => {
    const g = groupPlaces(rows, [], [work("1", null, 8.99, 76.53), work("2", "Kollam"), work("3", "Somewhere")]);
    expect(g.find((x) => x.name === "Chavara")?.works).toHaveLength(1);
    expect(g.find((x) => x.name === "Kollam")?.works).toHaveLength(1);
    expect(g.find((x) => x.name === "Somewhere")).toMatchObject({ rows: [], latitude: null });
  });

  it("only attended ones at first; year, month and type narrow it; works have no date", () => {
    const g = groupPlaces(rows, [prog("p1", "a", "2026-12-24"), prog("p2", "d", "2026-11-02", "done", "wedding"), prog("p3", "d", "2027-01-10", "next")], [work("1", "Kollam")]);
    const ids = (f: object) => shownPlaces(g, { ...FIRST_FILTER, ...f }).flatMap((p) => [...p.programmes.map((x) => x.id), ...p.works.map((x) => x.id)]).sort();
    expect(ids({})).toEqual(["p1", "p2"]);
    expect(ids({ next: true, work: true })).toEqual(["1", "p1", "p2", "p3"]);
    expect(ids({ year: "2026", month: "11" })).toEqual(["p2"]);
    expect(ids({ kind: "wedding" })).toEqual(["p2"]);
    expect(ids({ done: false })).toEqual([]);
    expect(yearsOf(g)).toEqual(["2027", "2026"]);
  });

  it("gives one pin for programmes and one for works, none without a position", () => {
    const g = groupPlaces(rows, [prog("p1", "a", "2026-12-24"), prog("p2", "a", "2027-01-24", "next"), prog("p3", "e", "2026-12-24"), prog("p4", "d", "2027-01-01", "next")], [work("1", "Kollam")]);
    const pins = pinsOf(shownPlaces(g, { ...FIRST_FILTER, next: true, work: true }));
    expect(pins.map((p) => [p.name, p.kind, p.n])).toEqual([["Kollam", "done", 2], ["Kollam", "work", 1], ["Chavara", "next", 1]]);
  });

  it("nothing at all, and a (0, 0) of nothing typed", () => {
    expect(groupPlaces([], [], [])).toEqual([]);
    expect(pinsOf(shownPlaces(groupPlaces([row("z", "Z", 0, 0)], [prog("p", "z", "2026-01-01")], []), FIRST_FILTER))).toEqual([]);
  });
});
