import { describe, expect, it } from "vitest";
import { isLoginName, loginEmail, mailProblem, maskLogin } from "@/lib/login-name";
import { phoneProblem } from "@/lib/people";

// Owner, 30 Dec 2026: a new login has a mail ID; mail IDs and phone numbers are checked when they are typed.
describe("the mail ID", () => {
  it("a proper one passes", () => {
    for (const m of ["name@gmail.com", "anil.kumar+office@sansad.nic.in", "a1@example.co.in"]) expect(mailProblem(m), m).toBeNull();
  });
  it("one that is none is refused", () => {
    for (const m of ["", "anil", "anil@", "@gmail.com", "a b@gmail.com", "anil@gmail", "a@b@c.com", "anil@.com", "a..b@gmail.com", "x".repeat(95) + "@gmail.com", "<b>@gmail.com"]) expect(mailProblem(m), m).toBe("badMail");
  });
  it("a slip in the well-known names is pointed out", () => {
    for (const m of ["anil@gmial.com", "anil@gmail.con"]) expect(mailProblem(m), m).toBe("mailSlip");
  });
  it("an old user name still signs in, anything else does not", () => {
    expect(isLoginName("old.name_1")).toBe(true);
    expect(isLoginName("name@gmail.com")).toBe(true);
    for (const v of ["a", "a b", "x' or 1=1--", "a@b@c.com"]) expect(isLoginName(v), v).toBe(false);
  });
  it("the history never shows it whole", () => {
    expect(maskLogin("anilkumar@gmail.com")).not.toContain("anilkumar");
    expect(loginEmail("name@gmail.com")).toBe("name@gmail.com");
  });
});

describe("the phone number", () => {
  it("mobiles, landlines and foreign numbers pass", () => {
    for (const v of ["9847012345", "98470 12345", "09847012345", "+91 98470 12345", "0471 2345678", "+971 50 123 4567"]) expect(phoneProblem(v), v).toBeNull();
  });
  it("too short, too long, made up or with letters is refused", () => {
    for (const v of ["12345", "984701234", "98470123456", "1234567890", "9999999999", "98470abcde", "+12"]) expect(phoneProblem(v), v).toBe("badPhone");
  });
});
