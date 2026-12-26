import { describe, expect, it } from "vitest";
import { at } from "@/lib/alert-due";
import { parseRideAnswer, readRideAnswer, rideLinkState, showsPhone } from "@/lib/ride-link";

// The links about the vehicle at the other end (update 7).
const leg = { arrivesAt: at("2027-02-01", "22:00"), cancelledAt: null };
const link = (purpose: string, x = {}) => ({ purpose, endedAt: null, usedAt: null, ...x });

describe("a link about the vehicle there", () => {
  it("the one to fill in ends at the arrival, the driver's 12 hours after it", () => {
    expect(rideLinkState(link("fill"), leg, at("2027-02-01", "21:59"))).toBe("open");
    expect(rideLinkState(link("fill"), leg, at("2027-02-01", "22:00"))).toBe("over");
    expect(rideLinkState(link("driver"), leg, at("2027-02-02", "09:59"))).toBe("open");
    expect(rideLinkState(link("driver"), leg, at("2027-02-02", "10:00"))).toBe("over");
  });
  it("ended, used or the journey called off: it opens nothing", () => {
    const now = at("2027-02-01", "10:00");
    expect(rideLinkState(link("driver", { endedAt: now }), leg, now)).toBe("over");
    expect(rideLinkState(link("fill", { usedAt: now }), leg, now)).toBe("used");
    expect(rideLinkState(link("driver"), { ...leg, cancelledAt: now }, now)).toBe("over");
  });
  it("the phone shows from midnight in India on the day of arrival", () => {
    expect(showsPhone(leg.arrivesAt, at("2027-01-31", "23:59"))).toBe(false);
    expect(showsPhone(leg.arrivesAt, at("2027-02-01", "00:00"))).toBe(true);
    // After midnight, still waiting for a late one.
    expect(showsPhone(leg.arrivesAt, at("2027-02-02", "03:00"))).toBe(true);
  });
  it("an arrival soon after midnight: from 12 hours before, for the driver sets out the evening before", () => {
    const early = at("2027-02-02", "00:36");
    expect(showsPhone(early, at("2027-02-01", "12:35"))).toBe(false);
    expect(showsPhone(early, at("2027-02-01", "12:36"))).toBe(true);
    expect(showsPhone(early, at("2027-02-01", "21:36"))).toBe(true);
  });
  it("a name and a real phone are needed; the rest may be empty", () => {
    expect(readRideAnswer({ driver: " ", phone: "9876543210" })).toMatchObject({ ok: false, field: "driver" });
    for (const phone of ["", "12345", "call me", "javascript:alert(1)", "9".repeat(16)]) expect(readRideAnswer({ driver: "Ramesh", phone })).toMatchObject({ ok: false, field: "phone" });
    expect(readRideAnswer({ driver: "  Ramesh   K ", phone: "+91 98765 43210", vehicle: "x".repeat(200) })).toEqual({ ok: true, value: { driver: "Ramesh K", phone: "+91 98765 43210", vehicle: "x".repeat(80), wait: "" } });
  });
  it("what is kept reads back the same, anything else as nothing", () => {
    const value = { driver: "Ramesh", phone: "9876543210", vehicle: "KL 01", wait: "Exit 2" };
    expect(parseRideAnswer(JSON.stringify(value))).toEqual(value);
    for (const x of [null, "", "no", "[]", "{}", '{"driver":1}']) expect(parseRideAnswer(x)).toBeNull();
  });
});
