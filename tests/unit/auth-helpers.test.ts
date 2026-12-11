import { describe, expect, it } from "vitest";
import { deviceLabel } from "@/lib/device";
import { hashInviteToken, isInviteTokenShape, newInviteToken } from "@/lib/invite-token";

describe("deviceLabel", () => {
  it("names browser and system", () => {
    expect(
      deviceLabel("Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36"),
    ).toBe("Chrome on Android");
    expect(
      deviceLabel("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0"),
    ).toBe("Edge on Windows");
    expect(
      deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Mobile/15E148 Safari/604.1"),
    ).toBe("Safari on iPhone/iPad");
  });
  it("copes with missing or odd input", () => {
    expect(deviceLabel(null)).toBe("Unknown browser on unknown system");
    expect(deviceLabel("curl/8.0")).toBe("Unknown browser on unknown system");
  });
});

describe("invite tokens", () => {
  it("are random, well formed and stored only as a hash", () => {
    const a = newInviteToken();
    const b = newInviteToken();
    expect(a.token).not.toBe(b.token);
    expect(isInviteTokenShape(a.token)).toBe(true);
    expect(a.tokenHash).toBe(hashInviteToken(a.token));
    expect(a.tokenHash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.tokenHash).not.toContain(a.token);
  });
  it("rejects malformed tokens before any lookup", () => {
    for (const t of ["", "short", "x".repeat(44), "a".repeat(42) + "/", "../" + "a".repeat(40)]) {
      expect(isInviteTokenShape(t)).toBe(false);
    }
  });
});

import { pickupCard } from "@/lib/pickup-card";

describe("pickupCard", () => {
  it("gives the executive everything needed to find the car", () => {
    const c = pickupCard({
      pickupPoint: "Hotel porch",
      fromPlace: "Hotel",
      toPlace: "Town Hall",
      departAt: new Date("2026-12-10T11:30:00+05:30"),
      driverName: "Ravi",
      vehicleNumber: "KL-01-AB-1234",
    });
    expect(c.title).toBe("Your car is here");
    expect(c.body).toBe("Pickup point: Hotel porch\nDriver: Ravi (phone on the trip page)\nVehicle: KL-01-AB-1234\nLeaving 11:30 for Town Hall");
    expect(c.body).not.toMatch(/\d{5}/); // the phone is sealed at rest; never copied into a notification
  });
  it("says what is missing instead of leaving blanks", () => {
    const c = pickupCard({ pickupPoint: null, fromPlace: "Office", toPlace: "Airport", departAt: new Date("2026-12-10T06:00:00+05:30"), driverName: null, vehicleNumber: null });
    expect(c.body).toContain("Pickup point: Office");
    expect(c.body).toContain("Driver: not entered");
  });
});
