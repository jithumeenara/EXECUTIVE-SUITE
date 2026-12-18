import { describe, expect, it } from "vitest";
import { balanceWording, personKey, staffBalance, summarisePeople, totalWithStaff } from "@/lib/staff-money";

describe("staffBalance", () => {
  it("is given + paid back - returned - spent", () => {
    expect(staffBalance({ givenPaise: 500000, returnedPaise: 100000, paidBackPaise: 20000, spentPaise: 250000 })).toBe(170000);
  });
  it("is zero for nothing", () => {
    expect(staffBalance({ givenPaise: 0, returnedPaise: 0, paidBackPaise: 0, spentPaise: 0 })).toBe(0);
  });
  it("is negative when the person spent their own money", () => {
    expect(staffBalance({ givenPaise: 0, returnedPaise: 0, paidBackPaise: 0, spentPaise: 45000 })).toBe(-45000);
  });
  it("is back to zero once the office paid the person back", () => {
    expect(staffBalance({ givenPaise: 0, returnedPaise: 0, paidBackPaise: 45000, spentPaise: 45000 })).toBe(0);
  });
});

describe("balanceWording", () => {
  it("says the person holds money when positive", () => {
    expect(balanceWording(12000)).toEqual({ kind: "holds", amountPaise: 12000 });
  });
  it("says the office owes when negative, with a positive amount", () => {
    expect(balanceWording(-12000)).toEqual({ kind: "owed", amountPaise: 12000 });
  });
  it("says even at zero", () => {
    expect(balanceWording(0)).toEqual({ kind: "even", amountPaise: 0 });
  });
});

describe("personKey", () => {
  it("separates accounts from staff rows", () => {
    expect(personKey({ userId: "a", driverId: null })).toBe("u:a");
    expect(personKey({ userId: null, driverId: "a" })).toBe("d:a");
  });
  it("refuses none or both", () => {
    expect(() => personKey({ userId: null, driverId: null })).toThrow();
    expect(() => personKey({ userId: "a", driverId: "b" })).toThrow();
  });
});

describe("summarisePeople", () => {
  const names = new Map([
    ["u:1", "Asha"],
    ["d:2", "Biju"],
  ]);
  it("adds money entries and approved expenses per person and sorts by name", () => {
    const rows = summarisePeople(
      [
        { userId: null, driverId: "2", kind: "GIVEN", amountPaise: 100000 },
        { userId: "1", driverId: null, kind: "GIVEN", amountPaise: 50000 },
        { userId: "1", driverId: null, kind: "RETURNED", amountPaise: 10000 },
        { userId: "1", driverId: null, kind: "PAID_BACK", amountPaise: 5000 },
      ],
      [
        { userId: "1", driverId: null, amountPaise: 20000 },
        { userId: null, driverId: "2", amountPaise: 30000 },
        { userId: null, driverId: null, amountPaise: 99999 }, // the office's own: not a person
      ],
      names,
    );
    expect(rows.map((r) => r.name)).toEqual(["Asha", "Biju"]);
    expect(rows[0]).toMatchObject({ key: "u:1", givenPaise: 50000, returnedPaise: 10000, paidBackPaise: 5000, spentPaise: 20000, balancePaise: 25000 });
    expect(rows[1]).toMatchObject({ key: "d:2", balancePaise: 70000 });
  });
  it("shows a person who only spent", () => {
    const rows = summarisePeople([], [{ userId: "1", driverId: null, amountPaise: 700 }], names);
    expect(rows).toHaveLength(1);
    expect(rows[0].balancePaise).toBe(-700);
  });
  it("is empty for no data", () => {
    expect(summarisePeople([], [], names)).toEqual([]);
  });
});

describe("totalWithStaff", () => {
  it("sums what staff hold, counting an office debt as less", () => {
    expect(totalWithStaff([{ balancePaise: 70000 }, { balancePaise: -20000 }])).toBe(50000);
    expect(totalWithStaff([])).toBe(0);
  });
});
