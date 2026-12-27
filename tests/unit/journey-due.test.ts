import { describe, expect, it } from "vitest";
import { at } from "@/lib/alert-due";
import { dueForLeg, dueForVisit, noteKeyOf, weekendKey, wayKey, type DueLeg, type DueVisit } from "@/lib/journey-due";

// What a flight or train has to say, and when (update 7).
const old = at("2027-01-10", "09:00");
const leg = (x: Partial<DueLeg> = {}): DueLeg => ({
  id: "l1", mode: "flight", carrier: "6E 2131", from: "Kochi", to: "Delhi", departsAt: at("2027-02-01", "06:40"), arrivesAt: at("2027-02-01", "09:50"),
  newTime: false, driver: "Ramesh", wait: null, boarded: false, landed: false, cancelledAt: null, createdAt: old, updatedAt: old, ride: "ready", sentIn: null, rideByOffice: false, goesOn: false, change: false,
  asked: false, gone: false, arrived: false, leaveBy: at("2027-02-01", "03:50"), beBy: at("2027-02-01", "04:40"), moved: null, comesTo: null, leavesFrom: null, told: new Map(), ...x,
});
const whats = (l: DueLeg, day: string, time: string) => dueForLeg(l, at(day, time), 15).filter((d) => d.fresh).map((d) => (d.kind === "landedYet" ? "landed" : String(d.facts.what)));

describe("a flight or train", () => {
  it("web check-in the day before, for a flight only", () => {
    expect(whats(leg(), "2027-01-31", "09:59")).toEqual([]);
    expect(whats(leg(), "2027-01-31", "10:00")).toEqual(["checkin"]);
    expect(whats(leg({ mode: "train" }), "2027-01-31", "10:00")).toEqual([]);
  });
  it("nobody picks up yet: two days before and the evening before, never twice in one round", () => {
    const l = leg({ mode: "train", ride: "none", driver: null });
    expect(whats(l, "2027-01-30", "07:59")).toEqual([]);
    expect(whats(l, "2027-01-30", "08:00")).toEqual(["noRide"]);
    const key = (d: string, t: string) => dueForLeg(l, at(d, t), 15)[0].key;
    expect(key("2027-01-30", "08:00")).toBe(key("2027-01-31", "17:59"));
    expect(key("2027-01-31", "18:00")).not.toBe(key("2027-01-30", "08:00"));
    expect(whats({ ...l, ride: "no" }, "2027-01-31", "18:00")).toEqual([]);
    expect(whats({ ...l, goesOn: true }, "2027-01-31", "18:00")).toEqual([]);
  });
  it("a driver sent in through the link: said once, in place of \"nobody picks up yet\"", () => {
    const l = leg({ mode: "train", ride: "asked", driver: null, sentIn: { id: "k1", at: at("2027-01-31", "18:30") } });
    expect(whats(l, "2027-01-31", "18:31")).toEqual(["rideSent"]);
    expect(dueForLeg(l, at("2027-01-31", "18:31"), 15)[0].key).toBe(dueForLeg(l, at("2027-01-31", "23:00"), 15)[0].key);
    expect(whats({ ...l, sentIn: null }, "2027-01-31", "18:31")).toEqual(["noRide"]);
  });
  it("our office there arranges it: its person in charge is meant too", () => {
    const l = leg({ mode: "train", ride: "asked", driver: null, rideByOffice: true, comesTo: { id: "b1", name: "Delhi flat" } });
    expect(dueForLeg(l, at("2027-01-30", "09:00"), 15).find((d) => d.facts.what === "noRide")?.facts).toMatchObject({ asked: true, baseId: "b1" });
  });
  it("leaving soon only when the programme does not ask itself; may be missed when nobody left", () => {
    expect(whats(leg({ mode: "train" }), "2027-02-01", "03:34")).toEqual([]);
    expect(whats(leg({ mode: "train" }), "2027-02-01", "03:35")).toEqual(["leave"]);
    expect(whats(leg({ mode: "train", asked: true }), "2027-02-01", "03:40")).toEqual([]);
    expect(whats(leg({ mode: "train", asked: true }), "2027-02-01", "05:00")).toEqual(["miss"]);
    expect(whats(leg({ mode: "train", asked: true, gone: true }), "2027-02-01", "05:00")).toEqual([]);
    expect(whats(leg({ mode: "train", change: true }), "2027-02-01", "05:00")).toEqual([]);
  });
  it("landed: asked five minutes after the time, not once it is marked or they have arrived", () => {
    expect(whats(leg({ boarded: true }), "2027-02-01", "09:54")).toEqual([]);
    expect(whats(leg({ boarded: true }), "2027-02-01", "09:55")).toEqual(["landed"]);
    expect(whats(leg({ landed: true }), "2027-02-01", "09:55")).toEqual([]);
    expect(whats(leg({ arrived: true }), "2027-02-01", "09:55")).toEqual([]);
    // Nobody is asked for the first time hours later, but an open question stays.
    expect(whats(leg({ boarded: true }), "2027-02-01", "14:00")).toEqual([]);
    expect(dueForLeg(leg({ boarded: true }), at("2027-02-01", "14:00"), 15)).toHaveLength(1);
  });
  it("a new time is told once for each time, only near the day", () => {
    const l = leg({ newTime: true, updatedAt: at("2027-01-31", "12:00") });
    expect(whats(l, "2027-01-31", "12:01")).not.toContain("newTime");
    expect(whats(l, "2027-01-31", "12:02")).toContain("newTime");
    expect(whats({ ...l, updatedAt: at("2027-01-20", "12:00") }, "2027-01-20", "12:10")).toEqual([]);
  });
  it("the office at the other end: told when the ticket is there, the evening before, and when it is off", () => {
    const l = leg({ comesTo: { id: "b1", name: "Delhi" }, updatedAt: at("2027-01-20", "12:00") });
    expect(whats(l, "2027-01-20", "12:04")).toEqual([]);
    expect(whats(l, "2027-01-20", "12:05")).toEqual(["coming"]);
    const eve = dueForLeg(l, at("2027-01-31", "18:00"), 15).filter((d) => d.facts.what === "coming").map((d) => d.key);
    expect(new Set(eve).size).toBe(2);
    const off = { ...l, cancelledAt: at("2027-01-21", "10:00"), updatedAt: at("2027-01-21", "10:00") };
    expect(whats(off, "2027-01-21", "10:05")).toEqual(["off"]);
    expect(whats({ ...off, createdAt: at("2027-01-21", "09:58") }, "2027-01-21", "10:05")).toEqual([]);
  });
  it("a ticket that fits no programme any more is asked about, and the answer is kept for that day only", () => {
    const l = leg({ moved: "2027-02-04", updatedAt: at("2027-01-20", "12:00") });
    const [d] = dueForLeg(l, at("2027-01-20", "12:10"), 15);
    expect(d.facts).toMatchObject({ what: "moved", now: "2027-02-04" });
    expect(noteKeyOf(d.facts)).toBe("moved:l1:2027-02-04");
  });
});

describe("days in Parliament without a ticket", () => {
  const visit = (x: Partial<DueVisit> = {}): DueVisit => ({ firstId: "p1", lastId: "p9", firstDay: "2027-02-01", lastDay: "2027-02-12", addedAt: old, hasOut: false, hasBack: false, weekends: [], ...x });
  const keys = (v: DueVisit, day: string, time = "09:00", notes: string[] = []) => dueForVisit(v, new Set(notes), at(day, time)).map((d) => d.key);
  it("the way there: two weeks, one week, three days and one day before", () => {
    expect(keys(visit(), "2027-01-17")).toEqual([]);
    expect(keys(visit(), "2027-01-18")).toEqual(["journey:noTicketOut:2027-02-01:14"]);
    expect(keys(visit(), "2027-01-25")).toEqual(["journey:noTicketOut:2027-02-01:7"]);
    expect(keys(visit(), "2027-01-31")).toEqual(["journey:noTicketOut:2027-02-01:1"]);
    expect(keys(visit(), "2027-01-18", "07:59")).toEqual([]);
  });
  it("a ticket or \"not needed\" ends it", () => {
    expect(keys(visit({ hasOut: true }), "2027-01-31")).toEqual([]);
    expect(keys(visit(), "2027-01-31", "09:00", [wayKey("out", "2027-02-01")])).toEqual([]);
  });
  it("the way back near the last day, the weekend a few days before it", () => {
    const v = visit({ hasOut: true, weekends: [{ saturday: "2027-02-06", beforeId: "p5" }] });
    expect(keys(v, "2027-02-02")).toEqual(["journey:weekend:2027-02-06:4"]);
    expect(keys(v, "2027-02-02", "09:00", [weekendKey("2027-02-06")])).toEqual([]);
    expect(keys(v, "2027-02-07")).toEqual(["journey:noTicketBack:2027-02-12:5"]);
    expect(keys(v, "2027-02-12")).toEqual(["journey:noTicketBack:2027-02-12:0"]);
  });
  it("days typed a minute ago are not asked about at once", () => {
    const [d] = dueForVisit(visit({ addedAt: at("2027-01-31", "08:30") }), new Set(), at("2027-01-31", "09:00"));
    expect(d.fresh).toBe(false);
  });
});
