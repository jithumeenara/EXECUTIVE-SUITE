import { describe, expect, it } from "vitest";
import { pickupCard } from "@/lib/pickup-card";
import { ml } from "@/i18n/dictionaries/ml";

// TGB-04: the card reaches the executive in their own language; never a phone number.
describe("pickup card in Malayalam", () => {
  const leg = { pickupPoint: "Hotel porch", fromPlace: "Hotel", toPlace: "Town Hall", departAt: new Date("2026-12-10T11:30:00+05:30"), driverName: "Ravi", vehicleNumber: "KL-01-AB-1234" };
  it("uses the Malayalam words and keeps the facts", () => {
    const c = pickupCard(leg, ml.messages.pickup);
    expect(c.title).toBe("നിങ്ങളുടെ കാർ എത്തി");
    expect(c.body).toContain("Hotel porch");
    expect(c.body).toContain("Ravi");
    expect(c.body).toContain("KL-01-AB-1234");
    expect(c.body).toContain("11:30");
    expect(c.body).not.toMatch(/\d{5}/);
  });
  it("says what is missing in Malayalam too", () => {
    const c = pickupCard({ ...leg, pickupPoint: null, driverName: null, vehicleNumber: null }, ml.messages.pickup);
    expect(c.body).toContain("Hotel");
    expect(c.body).toContain("ചേർത്തിട്ടില്ല");
  });
});
