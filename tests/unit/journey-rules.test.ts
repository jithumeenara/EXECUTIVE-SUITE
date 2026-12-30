import { describe, expect, it } from "vitest";
import { goesOnWith, legFrom, legNow, legStep, leaveForStation, mayMarkLeg, newTimes, nightFrom, programmeFor, reachAfter, rideState } from "@/lib/journey-rules";
import { STATIONS, stationOf } from "@/lib/stations";
import { stateAt } from "@/lib/where-region";
import { stateOfStop } from "@/lib/where-now";

const t = (s: string) => new Date(`${s}:00+05:30`);
const leg = (over = {}) => ({ mode: "flight", fromText: "Delhi", toText: "Kochi", departsAt: t("2027-02-01T17:05"), arrivesAt: t("2027-02-01T22:40"), boardedAt: null, landedAt: null, cancelledAt: null, ...over });

describe("stations", () => {
  it("a name, a code or a Malayalam name finds the station of that kind", () => {
    expect(stationOf("Delhi", "flight")?.code).toBe("DEL");
    expect(stationOf("Delhi", "train")?.code).toBe("NDLS");
    expect(stationOf("Kollam (QLN)", "train")?.code).toBe("QLN");
    expect(stationOf("കോഴിക്കോട് റെയിൽവേ സ്റ്റേഷൻ", "train")?.code).toBe("CLT");
    expect(stationOf("Kochi International Airport", "flight")?.code).toBe("COK");
    expect(stationOf("Chavara", "train")).toBeNull();
    expect(stationOf("Delhi", "car")).toBeNull();
    expect(stationOf("", "train")).toBeNull();
  });
  it("every name on the list finds itself, and its position lies in the state its name says", () => {
    for (const x of STATIONS) {
      expect(stationOf(x.en, x.kind)?.code, x.en).toBe(x.code);
      expect(stationOf(x.ml, x.kind)?.code, x.code).toBe(x.code);
      const state = stateOfStop(x.en);
      const there = stateAt(x.at.latitude, x.at.longitude);
      expect(there, x.en).not.toBeNull();
      if (state) expect(there, x.en).toBe(state);
    }
  });
  it("a place given with the leg wins over the list", () => {
    expect(legFrom({ mode: "train", fromText: "Kollam", toText: "", fromPlace: { latitude: 1, longitude: 2 } })).toEqual({ latitude: 1, longitude: 2 });
    expect(legFrom({ mode: "train", fromText: "Somewhere", toText: "", fromPlace: { latitude: null, longitude: null } })).toBeNull();
  });
});

describe("the road before and after", () => {
  it("leave by = departure less the time at the station less the road", () => {
    expect(leaveForStation({ mode: "train", departsAt: t("2027-02-01T17:05") }, 25)).toEqual(t("2027-02-01T16:10"));
    expect(leaveForStation({ mode: "flight", departsAt: t("2027-02-01T17:05") }, 25, { flight: 90, train: 30 })).toEqual(t("2027-02-01T15:10"));
    expect(leaveForStation({ mode: "flight", departsAt: t("2027-02-01T17:05") }, null)).toBeNull();
    expect(reachAfter({ mode: "train", arrivesAt: t("2027-02-01T22:40") }, 20)).toEqual(t("2027-02-01T23:10"));
  });
});

describe("marks", () => {
  it("got on, then landed; never landed by the clock alone", () => {
    expect(legStep(leg(), t("2027-02-01T12:00"))).toBeNull();
    expect(legStep(leg(), t("2027-02-01T16:50"))).toBe("boarded");
    expect(legStep(leg({ boardedAt: t("2027-02-01T17:00") }), t("2027-02-01T18:00"))).toBeNull();
    expect(legStep(leg(), t("2027-02-01T22:00"))).toBe("landed");
    expect(legNow(leg(), t("2027-02-01T23:30"))).toBe("due");
    expect(legNow(leg({ landedAt: t("2027-02-01T22:45") }), t("2027-02-01T23:30"))).toBe("landed");
    expect(legStep(leg({ cancelledAt: t("2027-02-01T10:00") }), t("2027-02-01T22:50"))).toBeNull();
  });
  it("too early, twice and called off are refused", () => {
    expect(mayMarkLeg("landed", leg(), t("2027-02-01T18:00"))).toEqual({ ok: false, say: "legTooEarly" });
    expect(mayMarkLeg("landed", leg({ landedAt: t("2027-02-01T22:45") }), t("2027-02-01T22:50"))).toEqual({ ok: false, say: "tripMarkedAlready" });
    expect(mayMarkLeg("boarded", leg({ cancelledAt: t("2027-02-01T10:00") }), t("2027-02-01T17:00"))).toEqual({ ok: false, say: "legGone" });
    expect(mayMarkLeg("landed", leg(), t("2027-02-03T10:00"))).toEqual({ ok: false, say: "tripTooLate" });
    expect(mayMarkLeg("landed", leg(), t("2027-02-01T22:50"))).toEqual({ ok: true });
  });
  // Owner, 30 Dec 2026: at three o'clock "Got on" was offered for a flight at five.
  it("got on is offered an hour before a flight, three quarters before a train", () => {
    const f = leg({ departsAt: t("2026-12-30T17:00"), arrivesAt: t("2026-12-30T19:00") });
    expect(legStep(f, t("2026-12-30T15:00"))).toBeNull();
    expect(mayMarkLeg("boarded", f, t("2026-12-30T15:00"))).toEqual({ ok: false, say: "legTooEarly" });
    expect(legStep(f, t("2026-12-30T16:00"))).toBe("boarded");
    expect(legStep({ ...f, mode: "train" }, t("2026-12-30T16:10"))).toBeNull();
    expect(legStep({ ...f, mode: "train" }, t("2026-12-30T16:15"))).toBe("boarded");
  });
  it("arrived is never offered before it has left", () => {
    const short = leg({ mode: "train", departsAt: t("2026-12-30T14:00"), arrivesAt: t("2026-12-30T14:30") });
    expect(legStep(short, t("2026-12-30T13:50"))).toBe("boarded");
    expect(mayMarkLeg("landed", short, t("2026-12-30T13:50"))).toEqual({ ok: false, say: "legTooEarly" });
    expect(legStep(short, t("2026-12-30T14:15"))).toBe("landed");
    const hop = leg({ departsAt: t("2026-12-30T14:00"), arrivesAt: t("2026-12-30T14:50") });
    expect(legStep(hop, t("2026-12-30T14:10"))).toBe("boarded");
    expect(legStep(hop, t("2026-12-30T14:20"))).toBe("landed");
  });
  it("on the way only once somebody said they got on", () => {
    const at = t("2027-02-01T17:30");
    expect(legNow(leg(), at)).toBe("unsaid");
    expect(legNow(leg({ boardedAt: t("2027-02-01T16:50") }), at)).toBe("flying");
    expect(legNow(leg({ boardedAt: t("2027-02-01T16:50") }), t("2027-02-01T16:55"))).toBe("on");
    expect(legNow(leg(), t("2027-02-01T16:55"))).toBe("ahead");
  });
});

describe("a change on the way", () => {
  const out = leg({ fromText: "Thiruvananthapuram", toText: "Bengaluru", departsAt: t("2027-02-01T06:00"), arrivesAt: t("2027-02-01T07:15") });
  const back = leg({ fromText: "Bengaluru", toText: "Thiruvananthapuram", departsAt: t("2027-02-01T18:00"), arrivesAt: t("2027-02-01T19:15") });
  const on = leg({ fromText: "Bengaluru", toText: "Delhi", departsAt: t("2027-02-01T09:30"), arrivesAt: t("2027-02-01T12:15") });
  it("the flight home in the evening is none, the next flight two hours later is", () => {
    expect(goesOnWith(out, on, [])).toBe(true);
    expect(goesOnWith(out, back, [])).toBe(false);
  });
  it("a programme between, another place or the wrong order is none", () => {
    expect(goesOnWith(out, { ...on, departsAt: t("2027-02-01T12:00") }, [{ startsAt: t("2027-02-01T09:00"), endsAt: t("2027-02-01T10:00") }])).toBe(false);
    expect(goesOnWith(out, { ...on, fromText: "Chennai" }, [])).toBe(false);
    expect(goesOnWith(on, out, [])).toBe(false);
  });
});

describe("a new time", () => {
  it("the arrival moves along, or is given too; nonsense is refused", () => {
    expect(newTimes(leg(), t("2027-02-01T18:05"), null)).toEqual({ departsAt: t("2027-02-01T18:05"), arrivesAt: t("2027-02-01T23:40") });
    expect(newTimes(leg(), null, t("2027-02-01T23:00"))).toEqual({ departsAt: t("2027-02-01T17:05"), arrivesAt: t("2027-02-01T23:00") });
    expect(newTimes(leg(), t("2027-02-01T23:00"), t("2027-02-01T22:00"))).toBeNull();
    expect(newTimes(leg(), t("2027-02-09T17:05"), null)).toBeNull();
  });
});

describe("where it belongs once its programme is gone", () => {
  const day = (d: string) => ({ id: d, startsAt: t(`${d}T11:00`), endsAt: t(`${d}T18:00`) });
  it("the way there goes to the next sitting day, the way back to the last", () => {
    const there = { departsAt: t("2027-02-01T06:00"), arrivesAt: t("2027-02-01T09:00") };
    expect(programmeFor(there, [day("2027-02-02"), day("2027-02-03")])).toBe("2027-02-02");
    const back = { departsAt: t("2027-02-04T20:00"), arrivesAt: t("2027-02-04T23:00") };
    expect(programmeFor(back, [day("2027-02-02"), day("2027-02-03")])).toBe("2027-02-03");
    expect(programmeFor(there, [day("2027-03-02")])).toBeNull();
  });
});

describe("the vehicle there", () => {
  it("a driver's name makes it arranged", () => {
    expect(rideState({ state: "none", driver: null, by: null })).toBe("none");
    expect(rideState({ state: "none", driver: null, by: "organisers" })).toBe("asked");
    expect(rideState({ state: "asked", driver: "Ramesh", by: "office" })).toBe("ready");
    expect(rideState({ state: "no", driver: null, by: null })).toBe("no");
  });
});

describe("nights follow the tickets", () => {
  const start = t("2027-02-01T18:00");
  const end = t("2027-02-02T04:00");
  const to = (state: string | null, a: string, b: string) => ({ departsAt: t(a), arrivesAt: t(b), to: state });
  it("the last landing says where; a night train is on the way", () => {
    expect(nightFrom([to("DL", "2027-02-01T06:00", "2027-02-01T09:00")], start, end, null)).toEqual({ on: "state", state: "DL" });
    expect(nightFrom([to("DL", "2027-01-25T06:00", "2027-01-25T09:00"), to("KL", "2027-02-01T18:00", "2027-02-01T21:00")], start, end, null)).toEqual({ on: "state", state: "KL" });
    expect(nightFrom([to("KL", "2027-02-01T21:00", "2027-02-02T06:00")], start, end, null)).toEqual({ on: "way" });
  });
  it("a landing long ago, unknown, or contradicted since says nothing", () => {
    expect(nightFrom([to("DL", "2027-01-01T06:00", "2027-01-01T09:00")], start, end, null)).toBeNull();
    expect(nightFrom([to(null, "2027-02-01T06:00", "2027-02-01T09:00")], start, end, null)).toBeNull();
    expect(nightFrom([to("DL", "2027-01-28T06:00", "2027-01-28T09:00")], start, end, { at: t("2027-01-31T10:00"), state: "KL" })).toBeNull();
    expect(nightFrom([], start, end, null)).toBeNull();
    // A programme there since then: they are still there.
    const old = [to("DL", "2027-01-20T06:00", "2027-01-20T09:00")];
    expect(nightFrom(old, start, end, null)).toBeNull();
    expect(nightFrom(old, start, end, { at: t("2027-01-31T11:00"), state: "DL" })).toEqual({ on: "state", state: "DL" });
  });
});
