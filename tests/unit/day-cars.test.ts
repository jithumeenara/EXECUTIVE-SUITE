import { describe, expect, it } from "vitest";
import { carsOf, fetchedFromHome, type CarChoice, type CarStop, type RideLeg } from "@/lib/day-cars";

// Real days (UPDATE9, A). Home is Kollam.
const KOLLAM = { latitude: 8.89, longitude: 76.6 }, CHAVARA = { latitude: 8.99, longitude: 76.53 }, TVM = { latitude: 8.48, longitude: 76.95 };
const TVM_AIR = { latitude: 8.48, longitude: 76.92 }, COK = { latitude: 10.15, longitude: 76.4 }, KOZHIKODE = { latitude: 11.25, longitude: 75.78 }, KANNUR = { latitude: 11.87, longitude: 75.37 };
const DELHI = { latitude: 28.61, longitude: 77.2 }, DEL_AIR = { latitude: 28.55, longitude: 77.1 }, MUMBAI = { latitude: 19.09, longitude: 72.87 };
const t = (d: number, h: string) => new Date(`2027-01-${String(d).padStart(2, "0")}T${h}:00+05:30`);
const stop = (id: string, d: number, h: string, point: CarStop["point"] = CHAVARA, x: Partial<CarStop> = {}): CarStop => ({ id, day: `2027-01-${String(d).padStart(2, "0")}`, at: t(d, h), private: false, point, ...x });
const leg = (id: string, a: Date, b: Date, from: RideLeg["from"], to: RideLeg["to"], x: Partial<RideLeg> = {}): RideLeg => ({ id, departsAt: a, arrivesAt: b, from, to, fromText: `${id}-from`, toText: `${id}-to`, secret: false, programmeId: null, ride: { given: true, whole: true, personId: null }, ...x });
let n = 0;
const pick = (d: number, h: string, x: Partial<CarChoice>): CarChoice => ({ id: `c${++n}`, programmeId: null, fromAt: t(d, h), untilAt: t(d + 1, "00:00"), away: false, onlyHere: false, kind: "list", driverId: "rajan", vehicleId: "bolero", createdAt: new Date(1_800_000_000_000 + n * 1000), ...x });
const off = new Set<string>();
const run = (stops: CarStop[], choices: CarChoice[] = [], legs: RideLeg[] = [], home: CarStop["point"] = KOLLAM) => {
  const m = carsOf({ stops, legs, choices, usual: { vehicleId: "innova", driverId: "suresh" }, home, ok: { driver: (id) => !off.has(id), vehicle: () => true } });
  return Object.fromEntries([...m].map(([id, c]) => [id, c.driverId ?? (c.rideLegId ? `ride:${c.rideLegId}` : null)]));
};

describe("at home", () => {
  const day = [stop("a", 4, "09:00"), stop("b", 4, "12:00"), stop("c", 4, "18:00")];
  it("the usual car and driver", () => expect(run(day)).toEqual({ a: "suresh", b: "suresh", c: "suresh" }));
  it("from here on; the evening back to usual", () => {
    const noon = pick(4, "12:00", { programmeId: "b" });
    expect(run(day, [noon])).toEqual({ a: "suresh", b: "rajan", c: "rajan" });
    expect(run(day, [noon, pick(4, "18:00", { programmeId: "c", kind: "usual", driverId: null, vehicleId: null })])).toEqual({ a: "suresh", b: "rajan", c: "suresh" });
  });
  it("only here", () => expect(run(day, [pick(4, "12:00", { programmeId: "b", onlyHere: true })])).toEqual({ a: "suresh", b: "rajan", c: "suresh" }));
  it("the programme it was chosen at is called off: the choice stays", () => expect(run([day[0], day[2]], [pick(4, "12:00", { programmeId: "b" })])).toEqual({ a: "suresh", c: "rajan" }));
  it("it is moved within the day: the choice counts from its time now", () => expect(run([day[0], stop("b", 4, "11:00"), day[2]], [pick(4, "12:00", { programmeId: "b" })])).toEqual({ a: "suresh", b: "rajan", c: "rajan" }));
  it("it left the day: \"only here\" does not go along", () => expect(run([stop("b", 5, "12:00")], [pick(4, "12:00", { programmeId: "b", onlyHere: true })])).toEqual({ b: "suresh" }));
  it("the whole day, and a breakfast added earlier later on", () => expect(run([stop("z", 4, "07:00"), ...day], [pick(4, "00:00", {})])).toEqual({ z: "rajan", a: "rajan", b: "rajan", c: "rajan" }));
  it("a stand-in until a date, and another car on one of the days", () => {
    const three = [stop("a", 4, "09:00"), stop("b", 5, "09:00"), stop("c", 6, "09:00"), stop("d", 7, "09:00")];
    const one = pick(5, "00:00", { driverId: "anil" });
    expect(run(three, [one, pick(4, "00:00", { untilAt: t(7, "00:00") })])).toEqual({ a: "rajan", b: "anil", c: "rajan", d: "suresh" });
  });
  it("somebody switched off meanwhile does not count", () => {
    off.add("rajan");
    expect(run(day, [pick(4, "00:00", {})])).toEqual({ a: "suresh", b: "suresh", c: "suresh" });
    off.clear();
  });
  it("another car, or none from us: nobody from the list", () => expect(run(day, [pick(4, "00:00", { kind: "none", driverId: null, vehicleId: null })])).toEqual({ a: null, b: null, c: null }));
  it("a private one neither gives nor takes", () => {
    const p = stop("p", 4, "11:00", null, { private: true });
    expect(run([...day, p], [pick(4, "11:00", { programmeId: "p", onlyHere: true })])).toEqual({ a: "suresh", p: "rajan", b: "suresh", c: "suresh" });
    expect(run([p, day[2]])).toEqual({ p: null, c: "suresh" });
  });
  it("a long way by the own car keeps it; Delhi without a ticket has none", () => expect(run([stop("k", 4, "09:00", KANNUR), stop("d", 6, "11:00", DELHI)])).toEqual({ k: "suresh", d: null }));
});

describe("by train or flight", () => {
  it("Chavara, the train to Kozhikode, two there, Kannur with another car, home at night", () => {
    const stops = [stop("chavara", 4, "09:00"), stop("k1", 4, "17:00", KOZHIKODE), stop("k2", 4, "19:00", KOZHIKODE), stop("kannur", 5, "10:00", KANNUR), stop("home", 6, "10:00")];
    const legs = [leg("up", t(4, "11:00"), t(4, "16:00"), KOLLAM, KOZHIKODE, { programmeId: "k1" }), leg("down", t(5, "16:00"), t(5, "23:30"), KANNUR, KOLLAM, { programmeId: "kannur" })];
    const got = run(stops, [pick(5, "10:00", { programmeId: "kannur", away: true, driverId: "babu" })], legs);
    // The driver from home takes them to the station; the ticket's car is there afterwards.
    expect(got).toEqual({ chavara: "suresh", k1: "suresh", k2: "ride:up", kannur: "babu", home: "suresh" });
    expect(carsOf({ stops, legs, choices: [], usual: { vehicleId: "innova", driverId: "suresh" }, home: KOLLAM, ok: { driver: () => true, vehicle: () => true } }).get("k1")?.rideLegId).toBe("up");
    expect([fetchedFromHome(legs, "up", KOLLAM), fetchedFromHome(legs, "down", KOLLAM)]).toEqual([false, true]);
  });
  it("only to the place: the next programme there has none", () => {
    const l = leg("up", t(4, "11:00"), t(4, "16:00"), KOLLAM, KOZHIKODE, { ride: { given: true, whole: false, personId: "babu" } });
    expect(run([stop("k1", 4, "17:00", KOZHIKODE), stop("k2", 4, "19:00", KOZHIKODE)], [], [l])).toEqual({ k1: "babu", k2: null });
  });
  it("a Parliament week with a weekend at home, and home by Kochi", () => {
    const stops = [stop("d1", 4, "11:00", DELHI), stop("d2", 8, "11:00", DELHI), stop("sat", 9, "11:00"), stop("d3", 11, "11:00", DELHI), stop("back", 13, "11:00", TVM)];
    const legs = [leg("a", t(3, "18:00"), t(3, "21:00"), TVM_AIR, DEL_AIR), leg("b", t(8, "20:00"), t(8, "23:00"), DEL_AIR, COK), leg("c", t(10, "18:00"), t(10, "21:00"), TVM_AIR, DEL_AIR), leg("d", t(12, "18:00"), t(12, "21:00"), DEL_AIR, TVM_AIR)];
    expect(run(stops, [], legs)).toEqual({ d1: "ride:a", d2: "ride:a", sat: "suresh", d3: "ride:c", back: "suresh" });
  });
  it("a choice of the morning in Delhi does not come home with them", () => {
    const stops = [stop("d", 4, "09:00", DELHI), stop("h", 4, "20:00")];
    const legs = [leg("a", t(3, "18:00"), t(3, "21:00"), TVM_AIR, DEL_AIR), leg("b", t(4, "14:00"), t(4, "17:00"), DEL_AIR, TVM_AIR)];
    expect(run(stops, [pick(4, "09:00", { away: true, driverId: "babu" })], legs)).toEqual({ d: "babu", h: "suresh" });
  });
  it("no ticket back: the first programme near home ends the stay, and it stays ended", () => {
    const stops = [stop("d", 4, "11:00", DELHI), stop("h", 6, "11:00"), stop("x", 7, "11:00", null)];
    expect(run(stops, [], [leg("a", t(3, "18:00"), t(3, "21:00"), TVM_AIR, DEL_AIR)])).toEqual({ d: "ride:a", h: "suresh", x: "suresh" });
  });
  it("Delhi, Mumbai, Delhi: still away", () => {
    const legs = [leg("a", t(3, "18:00"), t(3, "21:00"), TVM_AIR, DEL_AIR), leg("b", t(4, "18:00"), t(4, "20:00"), DEL_AIR, MUMBAI), leg("c", t(5, "18:00"), t(5, "20:00"), MUMBAI, DEL_AIR)];
    expect(run([stop("m", 5, "11:00", MUMBAI), stop("d", 6, "11:00", DELHI)], [], legs)).toEqual({ m: "ride:b", d: "ride:c" });
  });
  it("a private ticket: nothing is said of the car after it", () => expect(run([stop("d", 4, "11:00", DELHI)], [], [leg("a", t(3, "18:00"), t(3, "21:00"), TVM_AIR, DEL_AIR, { secret: true })])).toEqual({ d: null }));
  it("stations not on the map: away, and home where they left from", () => {
    const legs = [leg("a", t(4, "06:00"), t(4, "09:00"), null, null, { fromText: "Kollam", toText: "Somewhere" }), leg("b", t(4, "15:00"), t(4, "18:00"), null, null, { fromText: "Somewhere", toText: "kollam " })];
    expect(run([stop("s", 4, "11:00", null), stop("h", 4, "20:00", null)], [], legs)).toEqual({ s: "ride:a", h: "suresh" });
  });
  it("no home on the map: away for the day of arrival only", () => expect(run([stop("k", 4, "17:00", KOZHIKODE), stop("n", 5, "10:00")], [], [leg("a", t(4, "11:00"), t(4, "16:00"), KOLLAM, KOZHIKODE)], null)).toEqual({ k: "ride:a", n: "suresh" }));
});
