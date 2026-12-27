import { describe, expect, it } from "vitest";
import { delaysOf, type DelayStop } from "@/lib/delay";
import { oddTrip, timesKey } from "@/lib/day-note";

const at = (hhmm: string) => new Date(`2027-01-11T${hhmm}:00+05:30`);
const stop = (id: string, from: string, to: string, x: Partial<DelayStop> = {}): DelayStop => ({ id, due: at(from), startsAt: at(from), endsAt: at(to), fixedEnd: false, departedAt: null, arrivedAt: null, overAt: null, minutes: 30, landing: null, ...x });
const late = (list: DelayStop[]) => [...delaysOf(list)].map(([id, d]) => [id, d.late, d.cause.mark]);

describe("running late (DECISIONS 82)", () => {
  it("nothing marked, or left in time: nothing", () => {
    expect(late([stop("a", "11:00", "12:00"), stop("b", "12:05", "13:00")])).toEqual([]);
    expect(late([stop("a", "11:00", "12:00", { departedAt: at("10:35") })])).toEqual([]);
  });
  it("left late: that one, and the next only when the time between does not make up for it", () => {
    const a = stop("a", "11:00", "12:00", { departedAt: at("10:55") });
    expect(late([a, stop("b", "13:00", "14:00")])).toEqual([["a", 25, "left"]]);
    expect(late([a, stop("b", "12:40", "13:40"), stop("c", "16:00", "17:00")])).toEqual([["a", 25, "left"], ["b", 15, "left"]]);
  });
  it("a break that was really taken on the way counts", () => {
    expect(late([stop("a", "11:00", "12:00", { departedAt: at("10:30") })])).toEqual([]);
    expect(late([stop("a", "11:00", "12:00", { departedAt: at("10:30"), taken: 30 })])).toEqual([["a", 30, "left"]]);
  });
  it("there already: only what comes after it; an end that was typed stays", () => {
    const a = { arrivedAt: at("11:40") };
    expect(late([stop("a", "11:00", "12:00", a), stop("b", "12:45", "13:40")])).toEqual([["b", 25, "arrived"]]);
    expect(late([stop("a", "11:00", "12:00", { ...a, fixedEnd: true }), stop("b", "12:45", "13:40")])).toEqual([]);
  });
  it("left from there late counts; a way that is not known says nothing", () => {
    const a = stop("a", "11:00", "12:00", { arrivedAt: at("11:00"), overAt: at("12:30") });
    expect(late([a, stop("b", "12:45", "13:40")])).toEqual([["b", 15, "over"]]);
    expect(late([a, stop("b", "12:45", "13:40", { minutes: null }), stop("c", "13:45", "15:00")])).toEqual([]);
    expect(late([stop("a", "11:00", "12:00", { departedAt: at("11:30"), minutes: null })])).toEqual([]);
  });
  it("with a flight its landing counts", () => {
    expect(late([stop("a", "11:00", "12:00", { departedAt: at("06:00"), landing: at("11:20"), minutes: 5 })])).toEqual([["a", 20, "left"]]);
  });
});

describe("a time that looks wrong (DECISIONS 83)", () => {
  const x = { departedAt: at("10:00"), arrivedAt: at("10:15"), minutes: 60, legs: false, reasonFor: null };
  it("an hour's way in 15 minutes is asked about; half of it or more is not", () => {
    expect(oddTrip(x)).toEqual({ departedAt: at("10:00"), arrivedAt: at("10:15"), usual: 60 });
    expect(oddTrip({ ...x, arrivedAt: at("10:30") })).toBeNull();
  });
  it("not for a short way, one that is not known, a flight, or a time that is missing", () => {
    for (const y of [{ minutes: 15, arrivedAt: at("10:01") }, { minutes: null }, { legs: true }, { departedAt: null }, { arrivedAt: null }]) expect(oddTrip({ ...x, ...y })).toBeNull();
  });
  it("a reason closes it for these two times only", () => {
    const reasonFor = timesKey(x.departedAt, x.arrivedAt);
    expect(oddTrip({ ...x, reasonFor })).toBeNull();
    expect(oddTrip({ ...x, reasonFor, arrivedAt: at("10:16") })).not.toBeNull();
  });
});
