import { describe, expect, it } from "vitest";
import { PROTECTED_STATUSES, fromStored, isProtected, sameOfficial, toStored } from "@/lib/change-requests";

const slot = { officialStart: new Date("2027-01-28T03:30:00Z"), officialEnd: new Date("2027-01-28T04:30:00Z"), venueId: "0192f1e2-0000-7000-8000-000000000001" };

describe("change requests", () => {
  it("protects confirmed and later programmes, not drafts or plans", () => {
    expect(isProtected("CONFIRMED")).toBe(true);
    expect(isProtected("ONGOING")).toBe(true);
    expect(isProtected("POSTPONED")).toBe(true);
    expect(isProtected("DRAFT")).toBe(false);
    expect(isProtected("PLANNED")).toBe(false);
    expect(isProtected("CANCELLED")).toBe(false);
    expect(PROTECTED_STATUSES).not.toContain("PLANNED");
  });

  it("round-trips the stored official fields", () => {
    const back = fromStored(JSON.parse(JSON.stringify(toStored(slot))));
    expect(back).not.toBeNull();
    expect(sameOfficial(back!, slot)).toBe(true);
    expect(fromStored({ ...toStored(slot), venueId: null })?.venueId).toBeNull();
  });

  it("rejects stored values that are not a slot", () => {
    expect(fromStored(null)).toBeNull();
    expect(fromStored("x")).toBeNull();
    expect(fromStored({ officialStart: "soon", officialEnd: "later" })).toBeNull();
    expect(fromStored({ officialStart: 1, officialEnd: 2 })).toBeNull();
  });

  it("notices any change of time or venue", () => {
    expect(sameOfficial(slot, { ...slot, officialEnd: new Date("2027-01-28T05:00:00Z") })).toBe(false);
    expect(sameOfficial(slot, { ...slot, venueId: null })).toBe(false);
    expect(sameOfficial(slot, { ...slot })).toBe(true);
  });
});
