import { describe, expect, it } from "vitest";
import { MAX_LEND_DAYS, daysProblem, inForce, mayEndLending, mayLend, overlaps } from "@/lib/approval-delegation";

const today = "2026-12-17";

describe("lending the right to approve", () => {
  it("only the Global Admin, a Lead PA or the executive's Primary PA may lend it", () => {
    expect(mayLend({ role: "superadmin", isPrimary: false })).toBe(true);
    expect(mayLend({ role: "admin", isPrimary: false })).toBe(true);
    expect(mayLend({ role: "pa", isPrimary: true })).toBe(true);
    // A backup PA, also one who holds the right on loan now, cannot lend it on.
    expect(mayLend({ role: "pa", isPrimary: false })).toBe(false);
    expect(mayLend({ role: "executive", isPrimary: false })).toBe(false);
    expect(mayLend({ role: "staff", isPrimary: false })).toBe(false);
  });

  it("takes whole IST days from today, in order, at most a month", () => {
    expect(daysProblem(today, today, today)).toBeNull();
    expect(daysProblem(today, "2026-12-20", today)).toBeNull();
    expect(daysProblem("2026-12-16", "2026-12-20", today)).toBe("past");
    expect(daysProblem("2026-12-20", "2026-12-19", today)).toBe("order");
    expect(daysProblem(today, "2027-01-17", today)).toBe("long"); // 32 days
    expect(daysProblem(today, "2027-01-16", today)).toBeNull(); // 31 days
    expect(MAX_LEND_DAYS).toBe(31);
    expect(daysProblem("2027-06-01", "2027-06-02", today)).toBe("far");
    expect(daysProblem("not a day", today, today)).toBe("order");
  });

  it("is in force only on its days and until it is ended", () => {
    const row = { startsOn: "2026-12-17", endsOn: "2026-12-19", endedAt: null };
    expect(inForce(row, "2026-12-16")).toBe(false);
    expect(inForce(row, "2026-12-17")).toBe(true);
    expect(inForce(row, "2026-12-19")).toBe(true);
    expect(inForce(row, "2026-12-20")).toBe(false);
    expect(inForce({ ...row, endedAt: new Date() }, "2026-12-18")).toBe(false);
  });

  it("finds two loans of the same executive that share a day", () => {
    const a = { startsOn: "2026-12-17", endsOn: "2026-12-19" };
    expect(overlaps(a, { startsOn: "2026-12-19", endsOn: "2026-12-25" })).toBe(true);
    expect(overlaps(a, { startsOn: "2026-12-10", endsOn: "2026-12-17" })).toBe(true);
    expect(overlaps(a, { startsOn: "2026-12-20", endsOn: "2026-12-25" })).toBe(false);
  });

  it("is ended early by whoever may lend it, or given back by the person holding it", () => {
    const loan = { delegateId: "u-backup" };
    expect(mayEndLending({ id: "u-backup", role: "pa", isPrimary: false }, loan)).toBe(true);
    expect(mayEndLending({ id: "u-primary", role: "pa", isPrimary: true }, loan)).toBe(true);
    expect(mayEndLending({ id: "u-admin", role: "admin", isPrimary: false }, loan)).toBe(true);
    expect(mayEndLending({ id: "u-other", role: "pa", isPrimary: false }, loan)).toBe(false);
  });
});
