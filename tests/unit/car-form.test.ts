import { describe, expect, it } from "vitest";
import { checkCar, checkUntil } from "@/lib/car-form";

const A = "0193f6a0-0000-7000-8000-000000000001";
const form = (x: Partial<Parameters<typeof checkCar>[0]>) => checkCar({ kind: "list", driver: "", vehicle: "", words: "", ...x });

describe("the car sheet", () => {
  it("from the list: a driver, a car, or both", () => {
    expect(form({ driver: A })).toEqual({ ok: true, value: { kind: "list", driverId: A, vehicleId: null, words: null } });
    expect(form({})).toMatchObject({ ok: false, say: "carChoose" });
    expect(form({ driver: "1; drop" })).toMatchObject({ ok: false, say: "invalid" });
  });
  it("another car is said in words, and nothing else of the form counts", () => {
    expect(form({ kind: "other", words: "  The organisers'  car ", driver: A })).toEqual({ ok: true, value: { kind: "other", driverId: null, vehicleId: null, words: "The organisers' car" } });
    expect(form({ kind: "other", words: " " })).toMatchObject({ say: "carWords" });
    expect(form({ kind: "other", words: "x".repeat(161) })).toMatchObject({ say: "carWords" });
    expect(form({ kind: "none", driver: A })).toMatchObject({ value: { driverId: null } });
    expect(form({ kind: "root" })).toMatchObject({ say: "invalid" });
  });
  it("until a date", () => {
    expect(checkUntil("2027-01-04", "")).toBeNull();
    expect(checkUntil("2027-01-04", "2027-01-04")).toBeNull();
    expect(checkUntil("2027-01-04", "2027-01-08")).toBe("2027-01-08");
    expect(checkUntil("2027-01-04", "2027-01-03")).toBe("bad");
    expect(checkUntil("2027-01-04", "2027-04-01")).toBe("bad");
    expect(checkUntil("2027-01-04", "soon")).toBe("bad");
  });
});
