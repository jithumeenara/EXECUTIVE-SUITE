import { describe, expect, it } from "vitest";
import { countdownText } from "@/lib/countdown-text";

const min = (n: number) => n * 60_000;

describe("countdownText", () => {
  it("says how long until something, in both languages", () => {
    expect(countdownText(min(45))).toBe("in 45 min");
    expect(countdownText(min(65))).toBe("in 1 h 05 min");
    expect(countdownText(min(120))).toBe("in 2 h");
    expect(countdownText(min(45), "ml")).toBe("45 മിനിറ്റിൽ");
    expect(countdownText(min(65), "ml")).toBe("1 മണിക്കൂർ 5 മിനിറ്റിൽ");
    expect(countdownText(min(120), "ml")).toBe("2 മണിക്കൂറിൽ");
    expect(countdownText(0, "ml")).toBe("ഇപ്പോൾ");
  });
  it("says how much time is left", () => {
    expect(countdownText(min(45), "en", "left")).toBe("45 min left");
    expect(countdownText(min(45), "ml", "left")).toBe("ഇനി 45 മിനിറ്റ്");
    expect(countdownText(-1, "en", "left")).toBe("ending now");
    expect(countdownText(-1, "ml", "left")).toBe("ഇപ്പോൾ തീരും");
  });
});
