import { describe, expect, it } from "vitest";
import { at } from "@/lib/alert-due";
import { clashesOf } from "@/lib/day-clash";
import { delaysOf, lateMarks, type DelayStop } from "@/lib/delay";
import { analyseDay, type PlanProgramme } from "@/lib/conflicts";
import { dueForLeg, leftForStation, officeKey, type DueLeg } from "@/lib/journey-due";
import { endKnown, longerUntil, stillAt } from "@/lib/programme-rules";
import { marksFit } from "@/lib/trip-rules";

// Found by the deep review of updates 5 to 8 (27 Dec 2026).
const D = "2027-01-11";
const t = (hhmm: string, day = D) => at(day, hhmm);

describe("\"10 minutes more\" makes only the one they are at longer", () => {
  const p = (id: string, from: string, to: string, over: string | null = null, kind = "official") => ({ id, kind, startsAt: t(from), endsAt: t(to), overAt: over ? t(over) : null });
  it("not one that was over hours ago", () => {
    expect(stillAt([p("a", "10:00", "11:00")], t("14:00"))).toBeNull();
    expect(stillAt([p("a", "10:00", "11:00")], t("11:25"))?.id).toBe("a");
  });
  it("a stop inside a long sitting: the sitting, once the stop is over", () => {
    const day = [p("sitting", "11:00", "18:00", null, "parliament"), p("stop", "13:00", "14:00")];
    expect(stillAt(day, t("17:30"))?.id).toBe("sitting");
  });
  it("left from the last one: none, and not the one before it", () => {
    expect(stillAt([p("a", "10:00", "11:00"), p("b", "10:30", "11:30", "11:10")], t("11:20"))).toBeNull();
    // Out of a stop and back in the sitting around it.
    expect(stillAt([p("a", "10:00", "18:00"), p("b", "10:30", "11:30", "11:10")], t("11:20"))?.id).toBe("a");
  });
  it("past midnight too, but one answer adds an hour there at most", () => {
    const night = t("23:00");
    expect(longerUntil(night, t("00:11", "2027-01-12"), t("00:01", "2027-01-12"))).toEqual(t("00:11", "2027-01-12"));
    // "Ask me in 8 hours" is no programme until the morning.
    expect(longerUntil(night, t("06:00", "2027-01-12"), t("22:00"))).toEqual(t("23:59"));
    expect(longerUntil(night, t("08:01", "2027-01-12"), t("00:01", "2027-01-12"))).toEqual(t("01:01", "2027-01-12"));
    expect(longerUntil(t("10:00"), t("14:00"), t("11:00"))).toEqual(t("14:00"));
  });
  it("one that has not begun is not meant", () => expect(stillAt([p("a", "15:00", "16:00")], t("14:00"))).toBeNull());
});

describe("tickets", () => {
  const old = at("2027-01-01", "09:00");
  const leg = (x: Partial<DueLeg> = {}): DueLeg => ({
    id: "l1", mode: "train", carrier: "12623", from: "Kochi", to: "Delhi", departsAt: at("2027-02-01", "06:40"), arrivesAt: at("2027-02-01", "09:50"),
    newTime: false, driver: "Ramesh", wait: null, boarded: false, landed: false, cancelledAt: null, createdAt: old, updatedAt: old, ride: "ready", sentIn: null, rideByOffice: false, goesOn: false, change: false,
    asked: false, gone: false, arrived: false, leaveBy: at("2027-02-01", "03:50"), beBy: at("2027-02-01", "04:40"), moved: null, comesTo: { id: "b1", name: "Delhi" }, leavesFrom: null, told: new Map(), ...x,
  });
  const keys = (l: DueLeg, day: string, time: string, fresh?: boolean) => dueForLeg(l, at(day, time), 15).filter((d) => fresh === undefined || d.fresh === fresh).map((d) => d.key);

  it("a change to a ticket keeps the messages that wait, and makes no new one while it is typed", () => {
    const l = leg({ moved: "2027-02-04" });
    const before = keys(l, "2027-01-20", "22:29");
    expect(before.length).toBeGreaterThanOrEqual(2);
    const edited = { ...l, updatedAt: at("2027-01-20", "22:30") };
    expect(keys(edited, "2027-01-20", "22:31")).toEqual(before);
    expect(keys(edited, "2027-01-20", "22:31", true)).toEqual([]);
    expect(keys(edited, "2027-01-20", "22:36", true)).toEqual(before);
  });
  it("the office there is told the evening before, also when something was added that day", () => {
    const l = leg({ updatedAt: at("2027-01-31", "10:00") });
    const told = (day: string, time: string) => new Map([[officeKey("coming", "l1", "b1", l.arrivesAt), at(day, time)]]);
    const eve = (x: DueLeg, time = "18:00") => keys(x, "2027-01-31", time, true).filter((k) => k.endsWith(":eve"));
    // Its time may have been changed weeks ago as well.
    expect(eve({ ...l, told: told("2027-01-20", "12:05") })).toHaveLength(1);
    expect(eve({ ...l, newTime: true, told: told("2027-01-20", "12:05") })).toHaveLength(1);
    // This very time was told only that day, or not yet: not twice.
    expect(eve({ ...l, told: told("2027-01-31", "10:05") })).toEqual([]);
    expect(eve(l)).toEqual([]);
    // Still being typed: a little later.
    const typing = { ...l, updatedAt: at("2027-01-31", "18:30"), told: told("2027-01-20", "12:05") };
    expect(eve(typing, "18:31")).toEqual([]);
    expect(eve(typing, "18:36")).toHaveLength(1);
  });
  it("leaving the sitting is not leaving for the airport the next morning", () => {
    const leave = at("2027-02-01", "03:50");
    expect(leftForStation(at("2027-01-31", "18:00"), leave, 15)).toBe(false);
    expect(leftForStation(at("2027-02-01", "03:36"), leave, 15)).toBe(true);
    expect(leftForStation(null, leave, 15)).toBe(false);
  });
});

describe("running late", () => {
  const stop = (id: string, from: string, to: string, x: Partial<DelayStop> = {}): DelayStop => ({ id, due: t(from), startsAt: t(from), endsAt: t(to), fixedEnd: false, departedAt: null, arrivedAt: null, overAt: null, minutes: 20, landing: null, ...x });
  const end = (from: string, to: string, x = {}) => ({ kind: "official", startsAt: t(from), reachAt: null, endsAt: t(to), endSaid: false, ...x });

  it("an end somebody said is an end: arriving late does not make it longer again", () => {
    expect(endKnown(end("10:00", "11:00"))).toBe(false);
    expect(endKnown(end("10:00", "11:30"))).toBe(true);
    expect(endKnown(end("10:00", "10:40", { endSaid: true }))).toBe(true);
    expect(endKnown(end("10:00", "18:00", { kind: "parliament" }))).toBe(true);
    const a = stop("a", "10:00", "11:30", { arrivedAt: t("10:30"), fixedEnd: endKnown(end("10:00", "11:30")) });
    expect([...delaysOf([a, stop("b", "12:00", "13:00")])]).toEqual([]);
  });

  it("one mark, one message, however many programmes end meanwhile", () => {
    const day = [stop("a", "10:00", "11:00", { departedAt: t("09:50"), minutes: 60 }), stop("b", "11:10", "12:10"), stop("c", "12:20", "13:20"), stop("d", "13:30", "14:30")];
    const seen = new Set<string>();
    const first: string[] = [];
    for (const now of ["09:51", "11:01", "12:11", "13:21"]) {
      const marks = lateMarks(day, delaysOf(day), t(now));
      expect(marks).toHaveLength(1);
      seen.add(marks[0].key);
      first.push(marks[0].ahead[0].id);
    }
    expect(seen.size).toBe(1);
    expect(first).toEqual(["a", "b", "c", "d"]);
    expect(lateMarks(day, delaysOf(day), t("14:31"))).toEqual([]);
    // Its first one called off: the people of the next one get their own.
    const without = [{ ...day[1], departedAt: t("11:05") }, day[2]];
    expect(seen.has(lateMarks(without, delaysOf(without), t("11:06"))[0].key)).toBe(false);
  });
});

describe("marks and another time", () => {
  it("a mark of the old day does not go to the new one", () => {
    const marks = { departedAt: t("09:30"), arrivedAt: t("10:00") };
    expect(marksFit(marks, { startsAt: t("10:00"), reachAt: null }, { startsAt: t("10:30"), reachAt: null })).toBe(true);
    expect(marksFit(marks, { startsAt: t("10:00"), reachAt: null }, { startsAt: t("10:00", "2027-01-18"), reachAt: null })).toBe(false);
    expect(marksFit(marks, { startsAt: t("10:00"), reachAt: null }, { startsAt: t("10:00", "2027-01-12"), reachAt: null })).toBe(false);
    // Off to the airport in the night, and the meeting is moved to the evening while they fly.
    const flying = { departedAt: t("04:30"), arrivedAt: null };
    expect(marksFit(flying, { startsAt: t("11:00"), reachAt: null }, { startsAt: t("17:00"), reachAt: null }, [{ departsAt: t("07:00") }])).toBe(true);
  });
});

describe("the red mark", () => {
  it("not for one they are at already", () => {
    const plan = (id: string, from: string, to: string, x: Partial<PlanProgramme> = {}): PlanProgramme => ({ id, title: id, start: t(from), officialEnd: t(to), expectedEnd: null, venueId: id, venueName: id, status: "PLANNED", ...x });
    const estimates = { "a>b": { minutes: 60, roadKm: 40 } } as never;
    const day = (there: boolean) => clashesOf(analyseDay([plan("a", "10:00", "11:00"), plan("b", "10:30", "11:30", { there })], [], 15, estimates));
    expect(day(false).has("b")).toBe(true);
    expect(day(true).has("b")).toBe(false);
  });
});
