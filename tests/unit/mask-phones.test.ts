import { describe, expect, it } from "vitest";
import { alertTitle } from "@/lib/alert-text";
import { maskDeep, maskPhones } from "@/lib/mask-phones";

describe("a phone number typed in a sentence", () => {
  it("does not go on, however it is written", () => {
    for (const n of ["9876543210", "98765 43210", "98765-43210", "+91 98765 43210", "+919876543210", "919876543210", "09876543210"]) expect(maskPhones(`Call Raju ${n}.`), n).toBe("Call Raju ••••10.");
    expect(maskPhones("+971 50 123 4567")).toBe("••••67");
  });
  it("does not go on when it touches a word or is spaced in another way", () => {
    for (const n of ["987 654 3210", "9876 543 210", "98765 - 43210", "98765.43210", "98765–43210", "+91 (98765) 43210", "091-9876543210"]) expect(maskPhones(`Call ${n} now`), n).toBe("Call ••••10 now");
    expect(maskPhones("Raju-9876543210")).toBe("Raju-••••10");
    expect(maskPhones("Raju9876543210")).toBe("Raju••••10");
    expect(maskPhones("9876543210-driver")).toBe("••••10-driver");
    expect(maskPhones("Office 0471-2345678")).toBe("Office ••••78");
  });
  it("is quick with a very long text", () => {
    const t = Date.now();
    maskPhones("+9 ".repeat(100_000) + "9876 ".repeat(50_000));
    expect(Date.now() - t).toBeLessThan(2000);
  });
  it("leaves dates, times, money, flights, ids and plain numbers alone", () => {
    for (const t of ["26/12/2026, 10:30 AM", "2026-12-26T10:30:00.000Z", "₹12,50,00,000", "6E 2131", "KL-02-AB-1234", "0190a0a0-0000-7000-9876-543210987654", "Ward 12, 695001", "0190a0a0-0000-7000-9876-543210abcdef", "26.12.2026 10.30", "1234567890"]) expect(maskPhones(t)).toBe(t);
  });
  it("in the history: inside lists and objects, other values as they are", () => {
    expect(maskDeep({ reason: "ask 9876543210", n: 5, at: null, list: ["9876543210"], ok: true })).toEqual({ reason: "ask ••••10", n: 5, at: null, list: ["••••10"], ok: true });
    expect(maskDeep(undefined)).toBeUndefined();
  });
  it("in Telegram", () => expect(alertTitle("promise", { text: "Ring 98765 43210" }, { locale: "en", outside: false })).not.toMatch(/98765/));
});
