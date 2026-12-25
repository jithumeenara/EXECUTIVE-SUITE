import { describe, expect, it } from "vitest";
import { heldUntil, quietLabel, sendNow } from "@/lib/quiet-hours";

// NTF-02: quiet hours (IST minutes from midnight). Urgent alerts always go; the rest wait, never lost.
const at = (hhmm: string) => new Date(`2026-12-14T${hhmm}:00+05:30`);
const night = { quietFrom: 22 * 60, quietUntil: 6 * 60, telegram: true };

describe("quiet hours", () => {
  it("holds an ordinary alert inside quiet hours that run past midnight, until they end", () => {
    expect(heldUntil(at("23:15"), night)).toEqual(new Date("2026-12-15T06:00:00+05:30"));
    expect(heldUntil(at("05:59"), night)).toEqual(at("06:00"));
    expect(heldUntil(at("06:00"), night)).toBeNull();
    expect(heldUntil(at("21:59"), night)).toBeNull();
    expect(heldUntil(at("22:00"), night)).toEqual(new Date("2026-12-15T06:00:00+05:30"));
  });

  it("works for quiet hours inside one day", () => {
    const lunch = { quietFrom: 13 * 60, quietUntil: 14 * 60, telegram: true };
    expect(heldUntil(at("13:30"), lunch)).toEqual(at("14:00"));
    expect(heldUntil(at("14:00"), lunch)).toBeNull();
    expect(heldUntil(at("12:59"), lunch)).toBeNull();
  });

  it("holds nothing with no quiet hours, or the same start and end", () => {
    expect(heldUntil(at("23:00"), null)).toBeNull();
    expect(heldUntil(at("23:00"), { quietFrom: null, quietUntil: null, telegram: true })).toBeNull();
    expect(heldUntil(at("23:00"), { quietFrom: 600, quietUntil: 600, telegram: true })).toBeNull();
  });

  it("sends urgent alerts at once, also in quiet hours and with Telegram turned off", () => {
    expect(sendNow("critical", at("23:30"), night, "telegram")).toBe("send");
    expect(sendNow("critical", at("23:30"), { ...night, telegram: false }, "telegram")).toBe("send");
  });

  it("waits with ordinary alerts in quiet hours, and drops them only when the channel is off", () => {
    expect(sendNow("warning", at("23:30"), night, "telegram")).toBe("wait");
    expect(sendNow("info", at("09:00"), night, "telegram")).toBe("send");
    expect(sendNow("info", at("09:00"), { ...night, telegram: false }, "telegram")).toBe("skip");
    expect(sendNow("info", at("09:00"), null, "telegram")).toBe("send");
    expect(sendNow("info", at("09:00"), { quietFrom: null, quietUntil: null, telegram: true, push: false }, "push")).toBe("skip");
  });

  it("writes the quiet hours for the screen", () => {
    expect(quietLabel(night)).toBe("22:00–06:00");
    expect(quietLabel({ quietFrom: null, quietUntil: null })).toBeNull();
  });
});
