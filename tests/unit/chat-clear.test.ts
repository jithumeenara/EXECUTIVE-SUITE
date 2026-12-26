import { describe, expect, it } from "vitest";
import { clearNow } from "@/lib/chat-clear";

const sent = new Date("2027-01-22T04:00:00Z");
const after = (h: number) => new Date(sent.getTime() + h * 3_600_000);

describe("when a message leaves the chat", () => {
  it("never: stays", () => expect(clearNow("never", sent, after(47), [])).toBe(false));
  it("after a day", () => {
    expect(clearNow("day", sent, after(23.9), [])).toBe(false);
    expect(clearNow("day", sent, after(24), [])).toBe(true);
  });
  it("after 3 or 5 programmes that ended since, whatever the hour", () => {
    const ends = [-1, 1, 2, 3, 4, 9].map(after);
    expect(clearNow("three", sent, after(2.5), ends)).toBe(false);
    expect(clearNow("three", sent, after(3), ends)).toBe(true);
    expect(clearNow("five", sent, after(8), ends)).toBe(false);
    expect(clearNow("five", sent, after(9), ends)).toBe(true);
  });
  it("shortly before Telegram refuses, whoever chose to clear", () => {
    expect(clearNow("five", sent, after(45.9), [])).toBe(false);
    expect(clearNow("five", sent, after(46), [])).toBe(true);
    expect(clearNow("five", sent, after(48), [])).toBe(false);
  });
});
