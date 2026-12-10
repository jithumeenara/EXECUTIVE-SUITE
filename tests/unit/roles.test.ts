import { describe, expect, it } from "vitest";
import { isAdminPluginPath } from "@/lib/auth-paths";
import { assignableRoles, canManageAccount } from "@/lib/permissions";

describe("admin plugin endpoints are closed", () => {
  it.each([
    "/api/auth/admin/set-role",
    "/api/auth/admin/impersonate-user",
    "/api/auth//admin/set-role",
    "/api/auth/ADMIN/set-role",
    "/api/auth/%61dmin/set-role",
    "/api/auth/admin",
    "/api/auth/%E0%A4%A",
  ])("blocks %s", (p) => expect(isAdminPluginPath(p)).toBe(true));

  it.each(["/api/auth/sign-in/email", "/api/auth/get-session", "/api/auth/two-factor/enable", "/api/auth/administrator"])("allows %s", (p) =>
    expect(isAdminPluginPath(p)).toBe(false),
  );
});

describe("role hierarchy", () => {
  it("Global Admin manages every role", () => {
    expect(assignableRoles("superadmin")).toEqual(["superadmin", "admin", "pa", "executive"]);
    expect(canManageAccount("superadmin", "admin")).toBe(true);
  });
  it("Admin (Lead PA) manages only PA and Executive accounts", () => {
    expect(assignableRoles("admin")).toEqual(["pa", "executive"]);
    expect(canManageAccount("admin", "pa")).toBe(true);
    expect(canManageAccount("admin", "admin")).toBe(false);
    expect(canManageAccount("admin", "superadmin")).toBe(false);
  });
  it("PA and Executive manage no accounts", () => {
    expect(assignableRoles("pa")).toEqual([]);
    expect(canManageAccount("executive", "executive")).toBe(false);
    expect(canManageAccount("pa", null)).toBe(false);
  });
});

describe("two-step verification policy", async () => {
  const { isTwoFactorRequired, parsePolicy } = await import("@/lib/two-factor-policy");
  const { isTwoFactorDisablePath } = await import("@/lib/auth-paths");
  it("covers the right roles", () => {
    expect(isTwoFactorRequired("off", "superadmin")).toBe(false);
    expect(isTwoFactorRequired("admins", "admin")).toBe(true);
    expect(isTwoFactorRequired("admins", "pa")).toBe(false);
    expect(isTwoFactorRequired("staff", "pa")).toBe(true);
    expect(isTwoFactorRequired("staff", "executive")).toBe(false);
    expect(isTwoFactorRequired("all", "executive")).toBe(true);
  });
  it("treats unknown values as off", () => {
    expect(parsePolicy(null)).toBe("off");
    expect(parsePolicy("everyone")).toBe("off");
    expect(parsePolicy("staff")).toBe("staff");
  });
  it.each(["/api/auth/two-factor/disable", "/api/auth//two-factor/disable/", "/api/auth/TWO-FACTOR/%64isable"])("recognises %s", (p) =>
    expect(isTwoFactorDisablePath(p)).toBe(true),
  );
});
