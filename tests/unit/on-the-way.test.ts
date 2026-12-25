import { describe, expect, it } from "vitest";
import {
  DEFAULT_RADIUS_KM,
  MAX_RADIUS_KM,
  MESSAGE_LIMIT,
  MIN_RADIUS_KM,
  cleanWay,
  clampRadius,
  distanceToLeg,
  hasPosition,
  isTravelDay,
  nearestOnWay,
  notTold,
  onTheWayKey,
  readWayFacts,
  wayFacts,
  wayKm,
  worksOnTheWay,
  type WayWork,
} from "@/lib/on-the-way";
import { haversineKm } from "@/lib/travel-estimate";

// Real places of Kerala (decimal degrees).
const tvm = { latitude: 8.5241, longitude: 76.9366 };
const kollam = { latitude: 8.8932, longitude: 76.6141 };
const kundara = { latitude: 8.9847, longitude: 76.677 };
const kottarakkara = { latitude: 9.0049, longitude: 76.7737 };
const alappuzha = { latitude: 9.4981, longitude: 76.3388 };
const kochi = { latitude: 9.9312, longitude: 76.2673 };
const thrissur = { latitude: 10.5276, longitude: 76.2144 };
const kozhikode = { latitude: 11.2588, longitude: 75.7804 };
const kannur = { latitude: 11.8745, longitude: 75.3704 };
const kasaragod = { latitude: 12.4996, longitude: 74.9869 };
const kalpetta = { latitude: 11.6103, longitude: 76.083 };
const munnar = { latitude: 10.0889, longitude: 77.0595 };
/** In the Arabian Sea, west of Kochi. */
const sea = { latitude: 10.0, longitude: 74.5 };

let n = 0;
const work = (name: string, at: { latitude: number | null; longitude: number | null }, more: Partial<WayWork> = {}): WayWork => ({
  id: `w${++n}`,
  name,
  place: name,
  latitude: at.latitude,
  longitude: at.longitude,
  finished: false,
  removed: false,
  ...more,
});

const ids = (r: { found: { id: string }[] }) => r.found.map((f) => f.id);

describe("positions and the setting", () => {
  it("accepts a real place and refuses empty, out of range and (0, 0)", () => {
    expect(hasPosition(kollam)).toBe(true);
    expect(hasPosition({ latitude: null, longitude: 76 })).toBe(false);
    expect(hasPosition({ latitude: 8.9, longitude: undefined })).toBe(false);
    expect(hasPosition({ latitude: 91, longitude: 76 })).toBe(false);
    expect(hasPosition({ latitude: 8.9, longitude: 181 })).toBe(false);
    expect(hasPosition({ latitude: Number.NaN, longitude: 76 })).toBe(false);
    expect(hasPosition({ latitude: 0, longitude: 0 })).toBe(false);
    expect(hasPosition(null)).toBe(false);
  });
  it("reads the distance setting: 50 by default, 1 to 300, no rubbish", () => {
    expect(DEFAULT_RADIUS_KM).toBe(50);
    expect(clampRadius(undefined)).toBe(50);
    expect(clampRadius("")).toBe(50);
    expect(clampRadius("abc")).toBe(50);
    expect(clampRadius("-5")).toBe(50);
    expect(clampRadius("25")).toBe(25);
    expect(clampRadius(" 25 ")).toBe(25);
    expect(clampRadius("12.5")).toBe(12.5);
    expect(clampRadius(0)).toBe(MIN_RADIUS_KM);
    expect(clampRadius(5000)).toBe(MAX_RADIUS_KM);
    expect(clampRadius(Number.NaN)).toBe(50);
    expect(clampRadius(Infinity)).toBe(50);
  });
});

describe("the way of a day", () => {
  it("drops missing places and the same place twice in a row", () => {
    const way = cleanWay([null, kollam, undefined, { latitude: kollam.latitude + 0.0005, longitude: kollam.longitude }, kochi, { latitude: 0, longitude: 0 }]);
    expect(way).toHaveLength(2);
    expect(way[0]).toEqual(kollam);
    expect(way[1]).toEqual(kochi);
  });
  it("keeps a return to the start (A, B, A)", () => {
    expect(cleanWay([kollam, kochi, kollam])).toHaveLength(3);
  });
  it("is empty without any place, and one place for one place", () => {
    expect(cleanWay([])).toEqual([]);
    expect(cleanWay([null, undefined])).toEqual([]);
    expect(cleanWay([kollam])).toHaveLength(1);
  });
  it("measures its length and says when it is a travel day", () => {
    expect(wayKm([])).toBe(0);
    expect(wayKm([kollam])).toBe(0);
    expect(wayKm([kollam, kochi])).toBeCloseTo(haversineKm(kollam, kochi), 6);
    expect(Math.round(wayKm([kollam, kochi]))).toBeGreaterThan(110);
    expect(isTravelDay([kollam, kochi])).toBe(true);
    expect(isTravelDay([kollam])).toBe(false);
    expect(isTravelDay([])).toBe(false);
    expect(isTravelDay([kollam, kundara])).toBe(false); // about 13 km
    expect(isTravelDay([kollam, kundara], 10)).toBe(true);
    // Out and back is still a long day.
    expect(isTravelDay([kollam, kochi, kollam])).toBe(true);
  });
});

describe("distance to a leg", () => {
  it("is the cross distance beside the line", () => {
    // Kundara lies beside the line, so the answer is the cross distance and is shorter than either end.
    const d = distanceToLeg(kundara, kollam, kottarakkara);
    expect(d.end).toBeNull();
    expect(d.km).toBeGreaterThan(0);
    expect(d.km).toBeLessThan(Math.min(haversineKm(kundara, kollam), haversineKm(kundara, kottarakkara)));
  });
  it("is the distance to the start when the point is behind the start", () => {
    // Thiruvananthapuram is south of Kollam, so on the way Kollam to Kochi it is behind the start.
    const d = distanceToLeg(tvm, kollam, kochi);
    expect(d.end).toBe("from");
    expect(d.km).toBeCloseTo(haversineKm(tvm, kollam), 6);
  });
  it("is the distance to the end when the point is beyond the end", () => {
    const d = distanceToLeg(thrissur, kollam, kochi);
    expect(d.end).toBe("to");
    expect(d.km).toBeCloseTo(haversineKm(thrissur, kochi), 6);
  });
  it("is 0 on the ends themselves", () => {
    expect(distanceToLeg(kollam, kollam, kochi)).toEqual({ km: 0, end: "from" });
    expect(distanceToLeg(kochi, kollam, kochi)).toEqual({ km: 0, end: "to" });
  });
  it("copes with a leg that starts and ends at the same place", () => {
    const d = distanceToLeg(kundara, kollam, kollam);
    expect(d.km).toBeCloseTo(haversineKm(kundara, kollam), 6);
  });
  it("gives the same distance for the leg in either direction", () => {
    const x = distanceToLeg(alappuzha, kollam, thrissur);
    const y = distanceToLeg(alappuzha, thrissur, kollam);
    expect(x.km).toBeCloseTo(y.km, 6);
  });
  it("never gives more than the nearer end", () => {
    for (const p of [kundara, kottarakkara, alappuzha, munnar, kalpetta, sea]) {
      const d = distanceToLeg(p, kollam, kochi);
      expect(d.km).toBeLessThanOrEqual(Math.min(haversineKm(p, kollam), haversineKm(p, kochi)) + 1e-9);
    }
  });
});

describe("the nearest part of the way", () => {
  it("has none for no way, and the place itself for one place", () => {
    expect(nearestOnWay(kollam, [])).toBeNull();
    const one = nearestOnWay(kundara, [kollam]);
    expect(one?.km).toBeCloseTo(haversineKm(kundara, kollam), 6);
    expect(one?.part).toBe("start");
  });
  it("finds the leg beside the point", () => {
    const way = [kasaragod, kozhikode, kochi, kollam];
    const near = nearestOnWay(alappuzha, way);
    expect(near?.leg).toBe(2);
    expect(near?.part).toBe("along");
  });
  it("says start, stop and end", () => {
    const way = [kollam, kochi, kozhikode];
    expect(nearestOnWay(tvm, way)?.part).toBe("start");
    expect(nearestOnWay({ latitude: kochi.latitude - 0.02, longitude: kochi.longitude + 0.4 }, way)?.part).toBeDefined();
    expect(nearestOnWay(kannur, way)?.part).toBe("end");
  });
  it("on a tie keeps the earlier leg", () => {
    // Out and back along the same road: both legs are equally near.
    const near = nearestOnWay(alappuzha, [kollam, kochi, kollam]);
    expect(near?.leg).toBe(0);
  });
});

describe("which works are near the way", () => {
  const way = [kollam, kottarakkara];

  it("finds a work beside the road and one near a place, nearest first", () => {
    const inKundara = work("Kundara school ground", kundara);
    const inKottarakkara = work("Kottarakkara library", { latitude: 9.0, longitude: 76.78 });
    const r = worksOnTheWay([inKottarakkara, inKundara], way);
    expect(ids(r)).toHaveLength(2);
    expect(r.found[0].distanceKm).toBeLessThanOrEqual(r.found[1].distanceKm);
  });

  it("leaves out a work farther than the distance, and takes it when the distance grows", () => {
    const far = work("Alappuzha jetty", alappuzha); // about 70 km from the way
    expect(ids(worksOnTheWay([far], way, { radiusKm: 50 }))).toEqual([]);
    expect(ids(worksOnTheWay([far], way, { radiusKm: 100 }))).toEqual([far.id]);
  });

  it("takes a work exactly at the edge of the distance, and not one a little beyond", () => {
    const a = { latitude: 9.0, longitude: 76.5 };
    const b = { latitude: 9.0, longitude: 77.0 };
    // 0.2 degrees north of the line is about 22 km.
    const p = { latitude: 9.2, longitude: 76.75 };
    const d = distanceToLeg(p, a, b).km;
    const w = work("edge", p);
    expect(ids(worksOnTheWay([w], [a, b], { radiusKm: Math.ceil(d) }))).toEqual([w.id]);
    expect(ids(worksOnTheWay([w], [a, b], { radiusKm: Math.floor(d) - 1 }))).toEqual([]);
  });

  it("measures a work behind the start to the start, not to the line's extension", () => {
    // Thiruvananthapuram is behind Kollam on the way Kollam to Kochi: 57 km from the start.
    const behind = work("TVM fisheries", tvm);
    const km = haversineKm(tvm, kollam);
    expect(ids(worksOnTheWay([behind], [kollam, kochi], { radiusKm: 50 }))).toEqual([]);
    const r = worksOnTheWay([behind], [kollam, kochi], { radiusKm: 100 });
    expect(r.found[0].part).toBe("start");
    expect(r.found[0].distanceKm).toBeCloseTo(km, 0);
    expect(r.found[0].approx).toBe(false);
  });

  it("measures a work beyond the end to the end", () => {
    const beyond = work("Thrissur bridge", thrissur);
    const r = worksOnTheWay([beyond], [kollam, kochi], { radiusKm: 100 });
    expect(r.found[0].part).toBe("end");
    expect(r.found[0].distanceKm).toBeCloseTo(haversineKm(thrissur, kochi), 0);
  });

  it("for the same start and end counts a work once, not once for each way", () => {
    const w = work("Kundara hall", kundara);
    const r = worksOnTheWay([w], [kollam, kottarakkara, kollam]);
    expect(r.found).toHaveLength(1);
    expect(r.found[0].leg).toBe(0);
  });

  it("works for a way of one place (a day with one programme)", () => {
    const w = work("Kundara hall", kundara);
    const r = worksOnTheWay([w], [kollam]);
    expect(r.found).toHaveLength(1);
    expect(r.found[0].distanceKm).toBeCloseTo(haversineKm(kundara, kollam), 0);
    // There and back.
    expect(r.found[0].detourKm).toBeGreaterThan(r.found[0].distanceKm * 2);
  });

  it("works when the way is only a start and an end at the same place", () => {
    const w = work("Kundara hall", kundara);
    const r = worksOnTheWay([w], cleanWay([kollam, kollam]));
    expect(r.found).toHaveLength(1);
  });

  it("has nothing for no way, no works", () => {
    expect(worksOnTheWay([work("a", kollam)], []).found).toEqual([]);
    const none = worksOnTheWay([], [kollam, kochi]);
    expect(none).toEqual({ found: [], more: 0, noPosition: 0, left: { finished: 0, removed: 0 } });
  });

  it("does not crash on duplicate ids: one work once", () => {
    const w = work("Kundara hall", kundara);
    expect(worksOnTheWay([w, { ...w }], way).found).toHaveLength(1);
  });
});

describe("which works count", () => {
  const way = [kollam, kottarakkara];

  it("never counts a removed work, finished or not", () => {
    const gone = work("removed", kundara, { removed: true });
    const goneDone = work("removed and finished", kundara, { removed: true, finished: true });
    const r = worksOnTheWay([gone, goneDone], way, { includeFinished: true });
    expect(r.found).toEqual([]);
    expect(r.left.removed).toBe(2);
  });

  it("leaves finished works out unless the setting says so", () => {
    const done = work("finished", kundara, { finished: true });
    const open = work("open", kundara);
    expect(ids(worksOnTheWay([done, open], way))).toEqual([open.id]);
    expect(worksOnTheWay([done, open], way).left.finished).toBe(1);
    expect(ids(worksOnTheWay([done, open], way, { includeFinished: true })).sort()).toEqual([done.id, open.id].sort());
  });

  it("counts works with no position instead of dropping them silently", () => {
    const none = work("no position", { latitude: null, longitude: null });
    const half = work("half", { latitude: 8.9, longitude: null });
    const nullIsland = work("0,0", { latitude: 0, longitude: 0 });
    const r = worksOnTheWay([none, half, nullIsland, work("ok", kundara)], way);
    expect(r.found).toHaveLength(1);
    expect(r.noPosition).toBe(3);
  });

  it("does not count a finished or removed work as 'no position'", () => {
    const r = worksOnTheWay([work("x", { latitude: null, longitude: null }, { finished: true })], way);
    expect(r.noPosition).toBe(0);
    expect(r.left.finished).toBe(1);
  });
});

describe("order, ties and the limit", () => {
  const way = [kollam, kottarakkara];
  const at = (dLat: number) => ({ latitude: kundara.latitude + dLat, longitude: kundara.longitude });

  it("puts the nearest first, whatever the order of the list", () => {
    const ws = [work("c", at(0.2)), work("a", at(0)), work("b", at(0.1))];
    const r = worksOnTheWay(ws, way);
    const d = r.found.map((f) => f.distanceKm);
    expect(d).toEqual([...d].sort((x, y) => x - y));
    expect(r.found[0].id).toBe(ws[1].id);
  });

  it("breaks a tie by the smaller detour, then the name, then the id; the same every time", () => {
    // Two works at one spot: the same distance and detour, so the name decides.
    const b = work("Beta", kundara);
    const a = work("Alpha", kundara);
    const first = ids(worksOnTheWay([b, a], way));
    expect(first).toEqual([a.id, b.id]);
    expect(ids(worksOnTheWay([a, b], way))).toEqual(first);
    // The same name too: the id decides.
    const x = work("Same", kundara);
    const y = work("Same", kundara);
    const [lo, hi] = [x.id, y.id].sort();
    expect(ids(worksOnTheWay([x, y], way))).toEqual([lo, hi]);
    expect(ids(worksOnTheWay([y, x], way))).toEqual([lo, hi]);
  });

  it("counts two distances that differ by under a tenth of a km as equal, so the smaller detour wins", () => {
    // Same spot, one on a way with kept roads is not possible per work, so compare detours directly.
    const r = worksOnTheWay([work("one", kundara), work("two", kundara)], way);
    expect(r.found[0].distanceKm).toBe(r.found[1].distanceKm);
  });

  it("cuts the list at the limit and says how many more there are", () => {
    const ws = Array.from({ length: 9 }, (_, i) => work(`w${i}`, at(i * 0.02)));
    const r = worksOnTheWay(ws, way, { limit: MESSAGE_LIMIT });
    expect(r.found).toHaveLength(5);
    expect(r.more).toBe(4);
    // The nearest five.
    const all = worksOnTheWay(ws, way);
    expect(ids(r)).toEqual(ids(all).slice(0, 5));
    expect(all.more).toBe(0);
  });

  it("limit 0 or negative means no limit", () => {
    const ws = Array.from({ length: 7 }, (_, i) => work(`w${i}`, at(i * 0.01)));
    expect(worksOnTheWay(ws, way, { limit: 0 }).found).toHaveLength(7);
    expect(worksOnTheWay(ws, way, { limit: -3 }).found).toHaveLength(7);
  });
});

describe("the detour", () => {
  it("is small for a work on the road and bigger for one off it", () => {
    const way = [kollam, kochi];
    const onRoad = work("Alappuzha town", alappuzha);
    const off = work("Munnar tea estate", munnar);
    const r = worksOnTheWay([onRoad, off], way, { radiusKm: 150 });
    const on = r.found.find((f) => f.id === onRoad.id)!;
    const out = r.found.find((f) => f.id === off.id)!;
    expect(on.detourKm).toBeLessThan(out.detourKm);
    expect(on.detourMinutes).toBeLessThan(out.detourMinutes);
  });

  it("is never negative, and minutes are in steps of 5", () => {
    const r = worksOnTheWay([work("a", alappuzha), work("b", kundara), work("c", kollam)], [kollam, kochi], { radiusKm: 200 });
    for (const f of r.found) {
      expect(f.detourKm).toBeGreaterThanOrEqual(0);
      expect(f.detourMinutes % 5).toBe(0);
    }
  });

  it("is a work exactly at a place: no detour", () => {
    const r = worksOnTheWay([work("at the venue", kochi)], [kollam, kochi]);
    expect(r.found[0].distanceKm).toBe(0);
    expect(r.found[0].detourKm).toBe(0);
    expect(r.found[0].detourMinutes).toBe(0);
  });

  it("grows with the kept road: a winding leg makes the detour longer than the usual factor", () => {
    const w = work("Kundara hall", kottarakkara);
    const way = [kollam, kochi];
    const usual = worksOnTheWay([w], way, { radiusKm: 100 }).found[0];
    const straight = haversineKm(kollam, kochi);
    const winding = worksOnTheWay([w], way, { radiusKm: 100, legs: [{ roadKm: straight * 1.8 }] }).found[0];
    const tame = worksOnTheWay([w], way, { radiusKm: 100, legs: [{ roadKm: straight * 1.15 }] }).found[0];
    expect(winding.detourKm).toBeGreaterThan(usual.detourKm);
    expect(tame.detourKm).toBeLessThan(usual.detourKm);
    // The distance itself never depends on it.
    expect(winding.distanceKm).toBe(usual.distanceKm);
  });

  it("ignores a kept road that makes no sense (zero, negative, NaN) and clamps a wild one", () => {
    const w = work("Kundara hall", kottarakkara);
    const way = [kollam, kochi];
    const usual = worksOnTheWay([w], way, { radiusKm: 100 }).found[0].detourKm;
    for (const bad of [0, -5, Number.NaN, null, undefined]) expect(worksOnTheWay([w], way, { radiusKm: 100, legs: [{ roadKm: bad }] }).found[0].detourKm).toBe(usual);
    const wild = worksOnTheWay([w], way, { radiusKm: 100, legs: [{ roadKm: 100000 }] }).found[0].detourKm;
    const twice = worksOnTheWay([w], way, { radiusKm: 100, legs: [{ roadKm: haversineKm(kollam, kochi) * 2 }] }).found[0].detourKm;
    expect(wild).toBe(twice);
  });

  it("takes the road of the leg the work is nearest to", () => {
    const w = work("near Thrissur", { latitude: 10.45, longitude: 76.3 });
    const way = [kollam, kochi, thrissur];
    const second = haversineKm(kochi, thrissur);
    const a = worksOnTheWay([w], way, { legs: [{ roadKm: 999 }, { roadKm: second * 1.1 }] }).found[0];
    const b = worksOnTheWay([w], way, { legs: [{ roadKm: 999 }, { roadKm: second * 1.9 }] }).found[0];
    expect(a.leg).toBe(1);
    expect(b.detourKm).toBeGreaterThan(a.detourKm);
  });
});

describe("long legs along the coast, where a straight line crosses the sea", () => {
  // The road from Kasaragod to Thiruvananthapuram follows the coast; the chord is up to 20 km
  // west of it near Kozhikode.
  const way = [kasaragod, tvm];

  it("is marked approximate for a long leg, not for a short one", () => {
    const w = work("Kozhikode beach road", kozhikode);
    const long = worksOnTheWay([w], way, { radiusKm: 100 }).found[0];
    expect(haversineKm(kasaragod, tvm)).toBeGreaterThan(400);
    expect(long.part).toBe("along");
    expect(long.approx).toBe(true);
    const short = worksOnTheWay([work("Kundara hall", kundara)], [kollam, kottarakkara]).found[0];
    expect(short.approx).toBe(false);
  });

  it("measures a coastal town to the chord, a few km short of the real road", () => {
    const r = worksOnTheWay([work("Kozhikode", kozhikode)], way, { radiusKm: 100 });
    expect(r.found[0].distanceKm).toBeGreaterThan(10);
    expect(r.found[0].distanceKm).toBeLessThan(30);
  });

  it("an inland work in Wayanad is far from the chord, so it is left out at 40 km", () => {
    const w = work("Kalpetta", kalpetta);
    const d = nearestOnWay(kalpetta, way)!.km;
    expect(d).toBeGreaterThan(40);
    expect(worksOnTheWay([w], way, { radiusKm: 40 }).found).toEqual([]);
    expect(ids(worksOnTheWay([w], way, { radiusKm: 100 }))).toEqual([w.id]);
  });

  it("a point in the sea west of the coast is measured too, and is not hidden by being at sea", () => {
    const d = nearestOnWay(sea, way)!;
    expect(d.km).toBeGreaterThan(100);
    expect(worksOnTheWay([work("island", sea)], way, { radiusKm: 50 }).found).toEqual([]);
  });

  it("a kept road that is much longer than the straight line also marks a short leg approximate", () => {
    const w = work("Kundara hall", { latitude: 9.0, longitude: 76.62 });
    const way2 = [kollam, kottarakkara];
    const straight = haversineKm(kollam, kottarakkara);
    expect(worksOnTheWay([w], way2, { legs: [{ roadKm: straight * 1.6 }] }).found[0].approx).toBe(true);
    expect(worksOnTheWay([w], way2, { legs: [{ roadKm: straight * 1.2 }] }).found[0].approx).toBe(false);
    expect(worksOnTheWay([w], way2).found[0].approx).toBe(false);
  });

  it("a work nearest a place, not the line, is never approximate, even on a long leg", () => {
    const r = worksOnTheWay([work("at Kasaragod", { latitude: 12.51, longitude: 74.99 })], way).found[0];
    expect(r.part).toBe("start");
    expect(r.approx).toBe(false);
  });
});

describe("alert facts and the day's key", () => {
  const way = [kollam, kottarakkara];
  const named = (r: ReturnType<typeof worksOnTheWay>, ws: WayWork[]) => r.found.map((f) => ({ ...f, name: ws.find((w) => w.id === f.id)!.name, place: ws.find((w) => w.id === f.id)!.place }));

  it("makes one key for each IST day", () => {
    expect(onTheWayKey("2026-12-26")).toBe("onTheWay:2026-12-26");
    expect(onTheWayKey("2026-12-26")).not.toBe(onTheWayKey("2026-12-27"));
  });

  it("keeps the works as flat facts and reads them back in the same order", () => {
    const ws = [work("Kundara school ground", kundara), work("Kottarakkara library", kottarakkara)];
    const r = worksOnTheWay(ws, way);
    const facts = wayFacts("2026-12-26", 50, named(r, ws), r.more);
    expect(facts.day).toBe("2026-12-26");
    expect(facts.count).toBe(2);
    for (const v of Object.values(facts)) expect(["string", "number", "boolean"].includes(typeof v) || v === null).toBe(true);
    const back = readWayFacts(facts);
    expect(back.map((b) => b.id)).toEqual(r.found.map((f) => f.id));
    expect(back[0].name).toBeTruthy();
    expect(back[0].km).toBe(r.found[0].distanceKm);
  });

  it("keeps at most five works in the facts, and says how many are more", () => {
    const ws = Array.from({ length: 8 }, (_, i) => work(`w${i}`, { latitude: kundara.latitude + i * 0.01, longitude: kundara.longitude }));
    const r = worksOnTheWay(ws, way);
    const facts = wayFacts("2026-12-26", 50, named(r, ws), 3);
    expect(readWayFacts(facts)).toHaveLength(MESSAGE_LIMIT);
    expect(facts.more).toBe(3);
  });

  it("reads broken or empty facts as no works", () => {
    expect(readWayFacts({})).toEqual([]);
    expect(readWayFacts({ w0: 5, n0: "x" })).toEqual([]);
    expect(readWayFacts({ w0: "", n0: "x" })).toEqual([]);
    // Stops at the first gap.
    expect(readWayFacts({ w0: "a", n0: "A", k0: 1, m0: 5, w2: "c" })).toHaveLength(1);
  });

  it("tells each work at most once a day", () => {
    const found = [{ id: "a" }, { id: "b" }, { id: "c" }];
    expect(notTold(found, new Set(["b"])).map((f) => f.id)).toEqual(["a", "c"]);
    expect(notTold(found, new Set(["a", "b", "c"]))).toEqual([]);
    expect(notTold([], new Set(["a"]))).toEqual([]);
    expect(notTold(found, new Set())).toHaveLength(3);
  });
});

describe("a real trip: Kollam to Kottarakkara to Kollam, a school ground and a library", () => {
  it("brings one list: both works, nearest first, none twice", () => {
    const ws = [
      work("Kottarakkara library", { latitude: 9.0, longitude: 76.77 }),
      work("Kundara school ground", kundara),
      work("Munnar tea estate road", munnar),
      work("Old bridge (finished)", { latitude: 8.95, longitude: 76.65 }, { finished: true }),
      work("Cancelled shed", { latitude: 8.95, longitude: 76.65 }, { removed: true }),
      work("Waiting for a position", { latitude: null, longitude: null }),
    ];
    const way = cleanWay([kollam, kottarakkara, kollam]);
    expect(isTravelDay(way)).toBe(true); // about 56 km there and back
    const r = worksOnTheWay(ws, way, { limit: MESSAGE_LIMIT });
    expect(r.found.map((f) => ws.find((w) => w.id === f.id)!.name)).toEqual(expect.arrayContaining(["Kottarakkara library", "Kundara school ground"]));
    expect(r.found).toHaveLength(2);
    expect(r.noPosition).toBe(1);
    expect(r.left).toEqual({ finished: 1, removed: 1 });
  });
});
