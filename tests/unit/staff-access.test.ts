import { describe, expect, it } from "vitest";
import { drivesJourney, journeyAllowed, programmeAllowed, rangeDays, tripEnds, type StaffAccessView } from "@/lib/staff-access";
import { isUserNameLogin, loginLabel, toLoginEmail } from "@/lib/login-name";
import { navFor } from "@/components/shell/nav-items";
import { settingsFor } from "@/components/shell/settings-items";
import { en } from "@/i18n/dictionaries/en";
import { EVERYONE, NOT_STAFF, assignableRoles, canManageAccount } from "@/lib/permissions";

const TODAY = "2026-12-15";
const at = (s: string) => new Date(`${s}+05:30`);
const staff = (over: Partial<StaffAccessView> = {}): StaffAccessView => ({ driverId: "d1", range: "TODAY", travel: "OWN", markTrips: true, markProgrammes: false, seeContacts: false, executiveIds: ["e1"], ...over });
const trip = (from: string, to: string, over: object = {}) => ({ plannedDeparture: at(from), plannedArrival: at(to), actualDeparture: null, actualArrival: null, status: "PLANNED", segments: [{ driverId: "d1" }], ...over });
const programme = (from: string, to: string, over: object = {}) => ({ officialStart: at(from), officialEnd: at(to), expectedEnd: null, status: "PLANNED", ...over });

describe("which days a staff login sees", () => {
  it("today, today and tomorrow, or all", () => {
    expect(rangeDays("TODAY", TODAY)).toEqual({ from: TODAY, to: TODAY });
    expect(rangeDays("TODAY_TOMORROW", "2026-12-31")).toEqual({ from: "2026-12-31", to: "2027-01-01" });
    expect(rangeDays("ALL", TODAY)).toBeNull();
  });

  it("uses the Indian day, not UTC", () => {
    const s = staff();
    expect(programmeAllowed(s, TODAY, programme("2026-12-15T00:00", "2026-12-15T01:00"))).toBe(true);
    expect(programmeAllowed(s, TODAY, programme("2026-12-15T23:59", "2026-12-16T01:00"))).toBe(true);
    expect(programmeAllowed(s, TODAY, programme("2026-12-16T00:00", "2026-12-16T01:00"))).toBe(false);
    expect(programmeAllowed(s, TODAY, programme("2026-12-14T22:00", "2026-12-15T00:00"))).toBe(false);
    expect(programmeAllowed(staff({ range: "TODAY_TOMORROW" }), TODAY, programme("2026-12-16T10:00", "2026-12-16T11:00"))).toBe(true);
    expect(programmeAllowed(staff({ range: "TODAY_TOMORROW" }), TODAY, programme("2026-12-17T00:00", "2026-12-17T01:00"))).toBe(false);
  });

  it("keeps a programme that runs past midnight, also when extended", () => {
    expect(programmeAllowed(staff(), TODAY, programme("2026-12-14T22:00", "2026-12-15T00:30"))).toBe(true);
    expect(programmeAllowed(staff(), TODAY, programme("2026-12-14T22:00", "2026-12-14T23:30", { expectedEnd: at("2026-12-15T00:15") }))).toBe(true);
  });

  it("never shows a draft; other roles are not limited", () => {
    expect(programmeAllowed(staff({ range: "ALL" }), TODAY, programme("2026-12-15T10:00", "2026-12-15T11:00", { status: "DRAFT" }))).toBe(false);
    expect(programmeAllowed(null, TODAY, programme("2027-12-15T10:00", "2027-12-15T11:00", { status: "DRAFT" }))).toBe(true);
  });
});

describe("which trips a staff login sees", () => {
  const today = trip("2026-12-15T09:00", "2026-12-15T10:00");
  it("own trips only, or all", () => {
    expect(journeyAllowed(staff(), TODAY, today)).toBe(true);
    const other = { ...today, segments: [{ driverId: "d2" }, { driverId: null }] };
    expect(journeyAllowed(staff(), TODAY, other)).toBe(false);
    expect(journeyAllowed(staff({ travel: "ALL" }), TODAY, other)).toBe(true);
    expect(journeyAllowed(staff({ travel: "ALL" }), TODAY, trip("2026-12-16T09:00", "2026-12-16T10:00"))).toBe(false);
  });

  it("someone without a driver row drives nothing (an empty driver is not theirs)", () => {
    expect(drivesJourney(staff({ driverId: null }), { segments: [{ driverId: null }] })).toBe(false);
  });

  it("a trip that left last night stays until it has arrived", () => {
    const night = trip("2026-12-14T21:00", "2026-12-14T23:30", { actualDeparture: at("2026-12-14T21:05") });
    expect(journeyAllowed(staff(), TODAY, night)).toBe(true);
    expect(journeyAllowed(staff(), TODAY, { ...night, actualArrival: at("2026-12-14T23:40") })).toBe(false);
    expect(journeyAllowed(staff(), TODAY, { ...night, actualDeparture: null })).toBe(false);
    expect(journeyAllowed(staff(), TODAY, { ...night, status: "CANCELLED" })).toBe(false);
    expect(journeyAllowed(staff(), TODAY, { ...night, plannedDeparture: at("2026-12-12T21:00"), plannedArrival: at("2026-12-12T22:00") })).toBe(false);
  });
});

describe("which ends of a trip a driver marks", () => {
  const legs = (...drivers: (string | null)[]) => ({ segments: drivers.map((driverId) => ({ driverId })) });
  it("departed by the first leg's driver, arrived by the last leg's", () => {
    expect(tripEnds(staff(), legs("d1"))).toEqual({ departed: true, arrived: true });
    expect(tripEnds(staff(), legs("d1", null, "d2"))).toEqual({ departed: true, arrived: false });
    expect(tripEnds(staff(), legs("d2", null, "d1"))).toEqual({ departed: false, arrived: true });
    expect(tripEnds(staff(), legs("d2", "d1", "d2"))).toEqual({ departed: false, arrived: false });
  });
  it("nothing without legs, or for a login that is no driver", () => {
    expect(tripEnds(staff(), legs())).toEqual({ departed: false, arrived: false });
    expect(tripEnds(staff({ driverId: null }), legs(null))).toEqual({ departed: false, arrived: false });
  });
});

describe("the staff role is closed by default", () => {
  it("is not in the default list and cannot be given as a role", () => {
    expect(NOT_STAFF).not.toContain("staff");
    expect(EVERYONE).toContain("staff");
    for (const r of EVERYONE) expect(assignableRoles(r)).not.toContain("staff");
    expect(canManageAccount("superadmin", "staff")).toBe(true);
    for (const r of ["admin", "pa", "executive", "staff"] as const) expect(canManageAccount(r, "staff")).toBe(false);
  });
  it("gets a short menu", () => {
    expect(navFor("staff").map((i) => i.key)).toEqual(["home", "calendar", "travel", "tasks", "finance", "settings"]);
    expect(navFor("staff", { todayOnly: true }).map((i) => i.key)).toEqual(["home", "travel", "tasks", "finance", "settings"]);
    expect(settingsFor("staff", {}, en.settingsMenu).flatMap((g) => g.items.map((i) => i.key))).toEqual(["security"]);
  });
});

describe("user names", () => {
  it("become an internal address and back", () => {
    expect(toLoginEmail(" Rahim ")).toBe("rahim@staff.invalid");
    expect(toLoginEmail("A@B.in")).toBe("a@b.in");
    expect(toLoginEmail("  ")).toBe("");
    expect(loginLabel("rahim@staff.invalid")).toBe("rahim");
    expect(loginLabel("a@b.in")).toBe("a@b.in");
    expect(isUserNameLogin("x@staff.invalid.com")).toBe(false);
  });
});
