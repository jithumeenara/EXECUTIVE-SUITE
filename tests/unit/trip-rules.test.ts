import { describe, expect, it } from "vitest";
import { checkTrip, mayMark, nextStep, overlaps } from "@/lib/trip-rules";

const A = "0193f6a0-0000-7000-8000-000000000001";
const B = "0193f6a0-0000-7000-8000-000000000002";
const C = "0193f6a0-0000-7000-8000-000000000003";

describe("checkTrip", () => {
  it("takes empty choices", () => {
    const r = checkTrip({});
    expect(r).toEqual({ ok: true, value: { driverId: null, vehicleId: null, people: [], ownKm: null, ownMinutes: null, from: null } });
  });
  it("drops the driver from the people going along, and repeats", () => {
    const r = checkTrip({ driver: A, people: [A, B, B, C] });
    expect(r.ok && r.value.people).toEqual([B, C]);
  });
  it("refuses ids that are not ids", () => {
    expect(checkTrip({ driver: "1; drop" }).ok).toBe(false);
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
    expect(mayMark("arrived", null, p, at("2026-12-24T11:00:00Z"))).toEqual({ ok: false, say: "tripMarkedAlready" });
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
