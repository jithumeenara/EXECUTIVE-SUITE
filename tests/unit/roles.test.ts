import { describe, expect, it } from "vitest";
import { GA_POWERS, ROLES, isRole, may } from "@/lib/roles";

// One office role for every login, and the Global Admin (REBUILD.md section 2).
describe("roles", () => {
  it("has exactly two roles", () => {
    expect([...ROLES]).toEqual(["superadmin", "office"]);
  });

  it("knows only those two", () => {
    expect(isRole("office")).toBe(true);
    expect(isRole("superadmin")).toBe(true);
    for (const r of ["admin", "pa", "executive", "staff", "", null, undefined, "Office"]) expect(isRole(r)).toBe(false);
  });

  it("gives the Global Admin every Global Admin power", () => {
    for (const p of GA_POWERS) expect(may("superadmin", p)).toBe(true);
  });

  it("refuses every Global Admin power to an office login", () => {
    for (const p of GA_POWERS) expect(may("office", p)).toBe(false);
  });

  it("refuses everything to someone without a known role", () => {
    for (const p of GA_POWERS) {
      expect(may(null, p)).toBe(false);
      expect(may(undefined, p)).toBe(false);
      expect(may("admin" as never, p)).toBe(false);
    }
  });

  it("covers alert recipients, accounts, system settings and the full history", () => {
    expect([...GA_POWERS].sort()).toEqual(["accounts", "alerts", "history", "system"]);
  });
});
