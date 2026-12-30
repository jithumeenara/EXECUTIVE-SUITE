import { describe, expect, it } from "vitest";
import { earlyMark } from "@/lib/trip-rules";
import { checkLeg, checkTrip, freePosition, legJourneys, MAX_LEGS, mayMark, nextStep, overlaps } from "@/lib/trip-rules";

const A = "0193f6a0-0000-7000-8000-000000000001";
const B = "0193f6a0-0000-7000-8000-000000000002";
const C = "0193f6a0-0000-7000-8000-000000000003";

describe("checkTrip", () => {
  it("takes empty choices", () => {
    const r = checkTrip({});
    expect(r).toEqual({ ok: true, value: { people: [], ownKm: null, ownMinutes: null, from: null } });
  });
  it("counts everybody going along once", () => {
    const r = checkTrip({ people: [A, B, B, C] });
    expect(r.ok && r.value.people).toEqual([A, B, C]);
  });
  it("refuses ids that are not ids", () => {
    expect(checkTrip({ people: [A, "x"] }).ok).toBe(false);
  });
  it("checks km and minutes", () => {
    expect(checkTrip({ km: "23", minutes: "50" })).toMatchObject({ ok: true, value: { ownKm: 23, ownMinutes: 50 } });
    expect(checkTrip({ km: "-1" })).toMatchObject({ ok: false, say: "kmWrong", fields: ["km"] });
    expect(checkTrip({ km: "5001" })).toMatchObject({ ok: false, say: "kmWrong" });
    expect(checkTrip({ km: "2.5" })).toMatchObject({ ok: false, say: "kmWrong" });
    expect(checkTrip({ minutes: "0" })).toMatchObject({ ok: false, say: "minutesWrong" });
    expect(checkTrip({ minutes: "2881" })).toMatchObject({ ok: false, say: "minutesWrong" });
  });
  it("caps people going along", () => {
    const many = Array.from({ length: 21 }, (_, i) => `0193f6a0-0000-7000-8000-${String(i).padStart(12, "0")}`);
    expect(checkTrip({ people: many })).toMatchObject({ ok: false, say: "tooManyAlong" });
  });
});

describe("marks", () => {
  const p = { startsAt: new Date("2026-12-24T12:30:00Z"), endsAt: new Date("2026-12-24T13:30:00Z"), status: "planned" };
  const at = (iso: string) => new Date(iso);

  it("goes left, then arrived, then nothing", () => {
    expect(nextStep(null)).toBe("left");
    expect(nextStep({ departedAt: at("2026-12-24T11:30:00Z"), arrivedAt: null })).toBe("arrived");
    expect(nextStep({ departedAt: at("2026-12-24T11:30:00Z"), arrivedAt: at("2026-12-24T12:20:00Z") })).toBeNull();
  });
  it("is open from 12 h before the start to 12 h after the end", () => {
    expect(mayMark("left", null, p, at("2026-12-24T00:29:00Z"))).toEqual({ ok: false, say: "tripTooEarly" });
    expect(mayMark("left", null, p, at("2026-12-24T00:31:00Z"))).toEqual({ ok: true });
    expect(mayMark("left", null, p, at("2026-12-25T01:31:00Z"))).toEqual({ ok: false, say: "tripTooLate" });
  });
  it("refuses a step the page did not show", () => {
    expect(mayMark("arrived", null, p, at("2026-12-24T11:00:00Z"))).toEqual({ ok: true });
  });
  it("counts arrived only 2 minutes after leaving", () => {
    const left = { departedAt: at("2026-12-24T11:30:00Z"), arrivedAt: null };
    expect(mayMark("arrived", left, p, at("2026-12-24T11:31:00Z"))).toEqual({ ok: false, say: "tripArriveSoon" });
    expect(mayMark("arrived", left, p, at("2026-12-24T11:32:00Z"))).toEqual({ ok: true });
  });
  it("refuses a cancelled or postponed programme", () => {
    expect(mayMark("left", null, { ...p, status: "cancelled" }, at("2026-12-24T11:00:00Z"))).toEqual({ ok: false, say: "tripNotLive" });
    expect(mayMark("left", null, { ...p, status: "postponed" }, at("2026-12-24T11:00:00Z"))).toEqual({ ok: false, say: "tripNotLive" });
  });
});

describe("overlaps", () => {
  const d = (h: number) => new Date(Date.UTC(2026, 11, 24, h));
  it("is true only when the spans share time", () => {
    expect(overlaps({ from: d(9), to: d(11) }, { from: d(10), to: d(12) })).toBe(true);
    expect(overlaps({ from: d(9), to: d(10) }, { from: d(10), to: d(12) })).toBe(false);
  });
});

describe("checkLeg", () => {
  const prog = { startsAt: new Date("2026-12-28T05:30:00Z"), endsAt: new Date("2026-12-28T07:30:00Z") };
  const dep = new Date("2026-12-28T01:00:00Z");
  const arr = new Date("2026-12-28T04:00:00Z");
  const base = { mode: "flight", from: "  Thiruvananthapuram ", to: "Delhi", carrier: "AI 830", ticket: " PNR123 " };

  it("reads a good leg and trims it", () => {
    const r = checkLeg(base, dep, arr, prog);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.fromText).toBe("Thiruvananthapuram");
      expect(r.value.ticket).toBe("PNR123");
      expect(r.value.pickupPersonId).toBeNull();
    }
  });
  it("refuses a mode that is not offered", () => {
    expect(checkLeg({ ...base, mode: "rocket" }, dep, arr, prog)).toMatchObject({ ok: false, say: "invalid" });
  });
  it("needs from, to and both times", () => {
    expect(checkLeg({ ...base, from: " " }, dep, arr, prog)).toMatchObject({ say: "legFromMissing" });
    expect(checkLeg({ ...base, to: "" }, dep, arr, prog)).toMatchObject({ say: "legToMissing" });
    expect(checkLeg(base, null, arr, prog)).toMatchObject({ say: "legTimesMissing", fields: ["departs"] });
    expect(checkLeg(base, dep, null, prog)).toMatchObject({ say: "legTimesMissing", fields: ["arrives"] });
  });
  it("must arrive after it leaves, within 72 hours", () => {
    expect(checkLeg(base, arr, dep, prog)).toMatchObject({ say: "legTimesOrder" });
    expect(checkLeg(base, dep, dep, prog)).toMatchObject({ say: "legTimesOrder" });
    expect(checkLeg(base, dep, new Date(dep.getTime() + 73 * 3_600_000), prog)).toMatchObject({ say: "legTooLong" });
  });
  it("refuses a leg days away from the programme", () => {
    const far = new Date(prog.startsAt.getTime() - 5 * 86_400_000);
    expect(checkLeg(base, far, new Date(far.getTime() + 3_600_000), prog)).toMatchObject({ say: "legFarFromProgramme" });
  });
  it("a pickup from the list drops the typed name and phone", () => {
    const r = checkLeg({ ...base, pickupPerson: A, pickupName: "Someone", pickupPhone: "9876543210" }, dep, arr, prog);
    expect(r.ok && r.value).toMatchObject({ pickupPersonId: A, pickupName: null, pickupPhone: null });
  });
  it("refuses a pickup id that is not an id, and a phone that is not a phone", () => {
    expect(checkLeg({ ...base, pickupPerson: "1 OR 1=1" }, dep, arr, prog)).toMatchObject({ say: "invalid" });
    expect(checkLeg({ ...base, pickupName: "Ravi", pickupPhone: "call me" }, dep, arr, prog)).toMatchObject({ say: "phoneInvalid" });
    expect(checkLeg({ ...base, pickupName: "Ravi", pickupPhone: "+91 98765 43210" }, dep, arr, prog).ok).toBe(true);
  });
});

describe("freePosition", () => {
  it("takes the first gap", () => {
    expect(freePosition([])).toBe(1);
    expect(freePosition([1, 2, 4])).toBe(3);
  });
  it("is null when all are taken", () => {
    expect(freePosition(Array.from({ length: MAX_LEGS }, (_, i) => i + 1))).toBeNull();
  });
});

describe("legJourneys", () => {
  const p = { id: "p", startsAt: new Date("2026-12-28T05:30:00Z"), endsAt: new Date("2026-12-28T07:30:00Z") };
  const leg = (mode: string, a: string, b: string) => ({ mode, departsAt: new Date(a), arrivesAt: new Date(b) });

  it("legs before the start go there, from the programme before", () => {
    const j = legJourneys(p, "prev", [leg("car", "2026-12-28T00:00:00Z", "2026-12-28T01:00:00Z"), leg("flight", "2026-12-28T01:30:00Z", "2026-12-28T04:30:00Z")]);
    expect(j).toHaveLength(1);
    expect(j[0]).toMatchObject({ id: "legs-to:p", fromProgrammeId: "prev", toProgrammeId: "p", travelMinutes: 270, byRoad: false });
  });
  it("legs after the end come back; legs during it count for neither", () => {
    const j = legJourneys(p, null, [leg("train", "2026-12-28T06:00:00Z", "2026-12-28T06:30:00Z"), leg("bus", "2026-12-28T08:00:00Z", "2026-12-28T10:00:00Z")]);
    expect(j).toHaveLength(1);
    expect(j[0]).toMatchObject({ id: "legs-back:p", fromProgrammeId: "p", toProgrammeId: null, byRoad: true });
  });
  it("no legs, no journeys", () => {
    expect(legJourneys(p, "prev", [])).toEqual([]);
  });
});

it("“Left” counts from 12 hours before the first flight or train, not only before the programme", () => {
  const p = { startsAt: new Date("2026-12-24T05:30:00Z"), endsAt: new Date("2026-12-24T07:30:00Z"), status: "planned" };
  const evening = new Date("2026-12-23T13:00:00Z");
  expect(mayMark("left", null, p, evening)).toEqual({ ok: false, say: "tripTooEarly" });
  const legs = [{ departsAt: new Date("2026-12-24T12:00:00Z") }, { departsAt: new Date("2026-12-23T15:00:00Z") }];
  expect(mayMark("left", null, { ...p, legs }, evening)).toEqual({ ok: true });
  expect(mayMark("left", null, { ...p, legs }, new Date("2026-12-23T02:59:00Z"))).toEqual({ ok: false, say: "tripTooEarly" });
});

// Owner, 30 Dec 2026: a slip in the morning put them at a place of the afternoon without a word.
describe("a mark long before its time is asked about", () => {
  const T = (v: string) => new Date(`2026-12-30T${v}:00+05:30`);
  const p = { startsAt: T("17:00"), reachAt: null, endsAt: T("18:00"), status: "planned" };
  const none = { departedAt: null, arrivedAt: null };
  it("left more than an hour before the time to leave", () => {
    expect(earlyMark("left", none, p, T("16:00"), T("09:00"))).toBe(true);
    expect(earlyMark("left", none, p, T("16:00"), T("15:10"))).toBe(false);
    expect(earlyMark("left", none, p, null, T("09:00"))).toBe(false);
  });
  it("arrived more than an hour before the time to be there, unless they had left", () => {
    expect(earlyMark("arrived", none, p, null, T("09:00"))).toBe(true);
    expect(earlyMark("arrived", none, p, null, T("16:10"))).toBe(false);
    expect(earlyMark("arrived", { departedAt: T("08:00"), arrivedAt: null }, p, null, T("09:00"))).toBe(false);
  });
});
