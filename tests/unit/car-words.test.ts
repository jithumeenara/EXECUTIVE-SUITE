import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { breakButtons, buttonData, onWayButtons, readButton } from "@/lib/alert-text";
import { carChanges, carText, carView, NO_VIEW, type TripCarView } from "@/lib/car-words";

const ride = (programmeId: string | null) => ({ pickupName: "Faisal", rideVehicle: "Etios", pickupPerson: null, trip: programmeId ? { programmeId } : null });
const trip = { driver: { name: "Rajan" }, vehicle: { name: "Innova" }, carChoice: null, rideLeg: null };
const own: TripCarView = { driver: "Rajan", car: "Innova", none: false, there: null };

describe("which car, in names (UPDATE9, A)", () => {
  it("ours, another one in words, none, or not known", () => {
    expect(carText(en, carView(trip, "p1"))).toBe("Rajan · Innova");
    expect(carText(en, carView({ ...trip, driver: null, vehicle: null, carChoice: { kind: "other", words: "A taxi" } }, "p1"))).toBe("A taxi");
    expect(carText(en, carView({ ...trip, driver: null, vehicle: null, carChoice: { kind: "none", words: null } }, "p1"))).toBe(en.car.none);
    expect(carText(en, NO_VIEW)).toBe(en.car.unknown);
  });
  it("by train: ours to the station for that programme, the car there for the ones after it", () => {
    expect(carView({ ...trip, rideLeg: ride("p1") }, "p1")).toEqual({ ...own, there: { driver: "Faisal", car: "Etios" } });
    expect(carView({ ...trip, rideLeg: ride("p1") }, "p2")).toEqual({ driver: "Faisal", car: "Etios", none: false, there: null });
  });
  it("'from here' only where it changes, never at the first, and nothing about a private one", () => {
    const p = (id: string, car: TripCarView, hidden = false) => ({ id, private: hidden, car });
    const said = carChanges(en, [p("a", own), p("b", own), p("c", { ...own, driver: "Anil" }), p("d", { ...own, driver: "Suresh" }, true), p("e", { ...own, driver: "Anil" }), p("f", NO_VIEW), p("g", own)]);
    expect([...said.keys()]).toEqual(["c", "g"]);
    expect(said.get("c")).toContain("Anil");
    expect(said.get("c")).not.toContain("Innova");
  });
  it("the car at the other end is said once, on its own row", () => {
    const there = { driver: "Faisal", car: "Etios" };
    expect(carChanges(en, [{ id: "a", private: false, car: { ...own, there } }, { id: "b", private: false, car: { ...there, none: false, there: null } }]).size).toBe(0);
  });
});

describe("a break on Telegram", () => {
  const ID = "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b";
  const codes = (rows: ReturnType<typeof onWayButtons>) => rows.flat().map((b) => readButton("callback_data" in b ? b.callback_data : null)?.pressed);
  it("the buttons can be read back", () => {
    expect(codes(onWayButtons(ID, null, "en"))).toEqual([{ type: "answer", answer: { type: "arrived" } }]);
    expect(codes(onWayButtons(ID, 0, "ml"))[1]).toEqual({ type: "break", minutes: null, kind: null });
    // In a break: moving again (what they stopped is kept), or it was never one.
    expect(codes(onWayButtons(ID, 30, "en")).slice(1)).toEqual([{ type: "go" }, { type: "break", minutes: 0, kind: null }]);
    expect(codes(breakButtons(ID, null, "ml"))).toEqual([...["meal", "tea", "rest", "other"].map((kind) => ({ type: "break", minutes: null, kind })), { type: "onWay" }]);
    expect(codes(breakButtons(ID, "tea", "ml"))).toEqual([...[15, 30, 45, 60].map((minutes) => ({ type: "break", minutes, kind: "tea" })), { type: "onWay" }]);
  });
  it("another value is not a button of ours", () => {
    for (const bad of ["Qff", "Q1234", "Q5", "Qf", "Qb0", "Z1"]) expect(readButton(buttonData(ID, bad))).toBeNull();
  });
});
