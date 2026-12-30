import { describe, expect, it } from "vitest";
import { asksDone, isInfo, mayAnswer } from "@/lib/alerts";
import { progressAt } from "@/lib/day-progress";
import { kmLeft, offTheWay, isFresh } from "@/lib/km-left";
import { goneAt, visitEnd } from "@/lib/programme-rules";
import { endBreak, thereWith } from "@/lib/trip-break";
import { visitSlots, type Stop } from "@/lib/visit-slots";
import { withNow, type Around } from "@/lib/with-now";
import { placeWords, readWayFacts, wayFacts } from "@/lib/on-the-way";

const t = (hhmm: string) => new Date(`2026-12-27T${hhmm}:00+05:30`);
const M = 60_000;

describe("a break now", () => {
  const w = { left: t("17:40"), road: 30, taken: null, due: t("18:30") };
  it("says when they would be there with each length", () => {
    expect(thereWith(w, 15, t("17:50"))).toEqual({ at: t("18:25"), late: 0 });
    expect(thereWith(w, 30, t("17:50"))).toEqual({ at: t("18:40"), late: 10 });
    // The road should be behind them already: never there before the break is over.
    expect(thereWith(w, 15, t("18:20"))!.at).toEqual(t("18:35"));
    expect(thereWith({ ...w, road: null }, 15, t("17:50"))).toBeNull();
  });
  it("over early: only the minutes they really stopped", () => {
    expect(endBreak({ taken: 30, until: t("18:20") }, 30, t("18:02"))).toEqual({ taken: 12, last: 12, until: t("18:02") });
    expect(endBreak({ taken: 45, until: t("18:20") }, 30, t("17:51"))).toEqual({ taken: 20, last: 5, until: t("17:51") });
    expect(endBreak({ taken: 30, until: t("18:00") }, 30, t("18:02"))).toBeNull();
  });
  it("the mark on the line stands still meanwhile, and goes on from there", () => {
    const span = [[t("18:30").getTime(), t("19:30").getTime()]] as const;
    // Left 17:40, 20 minutes on the road, a break of 15 from 18:00, 40 minutes of road in all.
    const going = [[t("17:40").getTime(), t("18:35").getTime(), 15 * M, t("18:15").getTime()]] as const;
    const part = (at: string) => (progressAt(span, t(at).getTime(), going) as { part: number }).part;
    expect(part("18:01")).toBeCloseTo(0.5);
    expect(part("18:14")).toBeCloseTo(0.5);
    expect(part("18:25")).toBeCloseTo(0.75);
  });
});

describe("how far it still is", () => {
  const from = { latitude: 8.9, longitude: 76.6 };
  const to = { latitude: 9.5, longitude: 76.6 };
  const road = { from, to, km: 80, minutes: 120 };
  it("the share of the way still to go", () => {
    expect(kmLeft({ latitude: 9.2, longitude: 76.6 }, road)).toEqual({ km: 40, minutes: 60 });
    expect(kmLeft({ latitude: 9.5, longitude: 76.6 }, road).km).toBe(0);
  });
  it("a place far off the way, or an old one, says nothing", () => {
    expect(offTheWay({ latitude: 9.2, longitude: 76.65 }, road)).toBe(false);
    expect(offTheWay({ latitude: 9.2, longitude: 77.8 }, road)).toBe(true);
    expect(isFresh(t("18:00"), t("18:15"))).toBe(true);
    expect(isFresh(t("18:00"), t("18:16"))).toBe(false);
  });
});

describe("left for a later programme ends the one before it", () => {
  const p = (at: string, more: object = {}) => ({ kind: "official", startsAt: t(at), reachAt: null, placeId: at, trip: null, ...more }) as Parameters<typeof goneAt>[0];
  it("from the mark of the later one; not at the same place, not a sitting", () => {
    const a = p("10:00");
    const b = p("11:00", { trip: { departedAt: t("10:40"), arrivedAt: null } });
    expect(goneAt(a, [a, b])).toEqual(t("10:40"));
    expect(goneAt(b, [a, b])).toBeNull();
    expect(goneAt(a, [a, { ...b, placeId: "10:00" }])).toBeNull();
    // Arrived here after that mark: it is not left.
    expect(goneAt({ ...a, trip: { departedAt: null, arrivedAt: t("10:50") } } as never, [b])).toBeNull();
  });
});

describe("who is with the member now", () => {
  const p = (id: string, from: string, until: string, more: Partial<Around> = {}): Around => ({ id, due: t(from), startsAt: t(from), endsAt: t(until), overAt: null, departedAt: null, arrivedAt: null, ...more });
  it("on the way, at one, the next, then the last until they left", () => {
    const a = p("a", "10:00", "11:00", { departedAt: t("09:30"), arrivedAt: t("09:55") });
    const b = p("b", "12:00", "13:00");
    expect(withNow([a, b], t("09:40"))).toEqual({ id: "a", as: "next" });
    expect(withNow([{ ...a, arrivedAt: null }, b], t("09:40"))).toEqual({ id: "a", as: "way" });
    expect(withNow([a, b], t("10:30"))).toEqual({ id: "a", as: "on" });
    expect(withNow([{ ...a, overAt: t("10:40") }, { ...b, departedAt: t("10:40") }], t("10:45"))).toEqual({ id: "b", as: "way" });
    expect(withNow([a, b], t("11:30"))).toEqual({ id: "b", as: "next" });
    expect(withNow([a, b], t("14:00"))).toEqual({ id: "b", as: "last" });
    expect(withNow([a, { ...b, overAt: t("13:05") }], t("14:00"))).toBeNull();
    expect(withNow([a, b], t("16:30"))).toBeNull();
    expect(withNow([], t("16:30"))).toBeNull();
  });
});

describe("to know, and to answer", () => {
  it("a new flight time is information; the web check-in is answered with done", () => {
    expect(isInfo("journeyNow", { what: "newTime" })).toBe(true);
    expect(isInfo("journeyNow", { what: "leave" })).toBe(false);
    expect(isInfo("arrivedYet", {})).toBe(false);
    expect(asksDone("journey", { what: "checkin" })).toBe(true);
    expect(asksDone("journey", { what: "noRide" })).toBe(false);
    expect(mayAnswer("journey", { type: "did" })).toBe(true);
    expect(mayAnswer("fileStuck", { type: "did" })).toBe(false);
  });
});

describe("a stop at a work takes half an hour", () => {
  const at = (latitude: number, longitude: number) => ({ latitude, longitude });
  const stop = (title: string, due: string, until: string, point: Stop["point"], x: Partial<Stop> = {}): Stop => ({ title, due: t(due), until: t(until), point, hidden: false, legBefore: false, legAfter: false, ...x });
  const ask = (x: Partial<Stop> = {}) => visitSlots({ work: at(9.17, 76.5), from: null, now: t("06:00"), opens: t("07:00"), closes: t("21:00"), buffer: 15, stops: [stop("A", "09:00", "10:00", at(8.89, 76.61)), stop("B", "14:00", "15:00", at(9.49, 76.33), x)] }).find((s) => s.after === "A" && s.before === "B");
  it("says from when until when; a planned break is taken off", () => {
    const s = ask()!;
    expect(s.until.getTime() - s.start.getTime()).toBeGreaterThanOrEqual(30 * M);
    expect(ask({ pause: 20 })!.until.getTime()).toBe(s.until.getTime() - 20 * M);
    expect(ask({ pause: 600 })).toBeUndefined();
    expect(visitEnd(t("10:00"), null)).toEqual(t("10:30"));
  });
  it("a place typed as numbers is not said", () => {
    expect(placeWords("8.63866, 76.91697")).toBeNull();
    expect(placeWords("Ward 12, Karett")).toBe("Ward 12, Karett");
    expect(placeWords(null)).toBeNull();
  });
  it("the message keeps the time and between which programmes", () => {
    const w = { id: "x", name: "Road", place: null, km: 3, approx: false, amount: 1, spent: 0, stage: null, officer: null, at: "16:10", until: "16:40", after: "A", before: "B" };
    expect(readWayFacts(wayFacts("2026-12-28", [w], 0))).toEqual([w]);
  });
});
