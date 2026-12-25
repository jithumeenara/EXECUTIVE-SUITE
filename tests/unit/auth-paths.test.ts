import { describe, expect, it } from "vitest";
import { isOpenAuthPath } from "@/lib/auth-paths";

// Over HTTP only sign-in with a user name, sign-out and the session are open.
describe("open auth paths", () => {
  it("opens sign-in, sign-out and the session", () => {
    expect(isOpenAuthPath("POST", "/api/auth/sign-in/username")).toBe(true);
    expect(isOpenAuthPath("POST", "/api/auth/sign-out")).toBe(true);
    expect(isOpenAuthPath("GET", "/api/auth/get-session")).toBe(true);
    // The second step of signing in.
    expect(isOpenAuthPath("POST", "/api/auth/two-factor/verify-totp")).toBe(true);
    expect(isOpenAuthPath("POST", "/api/auth/two-factor/verify-backup-code")).toBe(true);
  });

  it("closes everything else", () => {
    for (const p of [
      "/api/auth/sign-up/email",
      "/api/auth/sign-in/email",
      "/api/auth/is-username-available",
      "/api/auth/update-user",
      "/api/auth/change-password",
      "/api/auth/request-password-reset",
      "/api/auth/reset-password",
      "/api/auth/delete-user",
      "/api/auth/list-sessions",
      "/api/auth/revoke-sessions",
      "/api/auth/admin/set-role",
      "/api/auth/two-factor/enable",
      "/api/auth/two-factor/disable",
      "/api/auth/two-factor/get-totp-uri",
      "/api/auth/two-factor/generate-backup-codes",
      "/api/auth/two-factor/view-backup-codes",
      "/api/auth/two-factor/send-otp",
      "/api/auth/two-factor/verify-otp",
    ]) {
      expect(isOpenAuthPath("POST", p)).toBe(false);
      expect(isOpenAuthPath("GET", p)).toBe(false);
    }
  });

  it("is not fooled by case, slashes or encoding", () => {
    expect(isOpenAuthPath("POST", "/api/auth//sign-in/username/")).toBe(true);
    expect(isOpenAuthPath("POST", "/API/AUTH/SIGN-UP/EMAIL")).toBe(false);
    expect(isOpenAuthPath("POST", "/api/auth/sign-up%2Femail")).toBe(false);
    expect(isOpenAuthPath("POST", "/api/auth/%E0%A4%A")).toBe(false);
    expect(isOpenAuthPath("GET", "/api/auth/sign-in/username")).toBe(false);
  });
});
