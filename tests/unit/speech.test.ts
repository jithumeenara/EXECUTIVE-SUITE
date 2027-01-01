import { describe, expect, it } from "vitest";
import { numberWords, spokenWords, timeWords } from "@/lib/speech";

describe("a written line as it is said", () => {
  it("says times in words", () => {
    expect(timeWords(9, 45, "ml")).toBe("രാവിലെ ഒമ്പതേമുക്കാലിന്");
    expect(timeWords(9, 0, "ml")).toBe("രാവിലെ ഒമ്പത് മണിക്ക്");
    expect(timeWords(14, 30, "ml")).toBe("ഉച്ചയ്ക്ക് രണ്ടരയ്ക്ക്");
    expect(timeWords(17, 15, "ml")).toBe("വൈകുന്നേരം അഞ്ചേകാലിന്");
    expect(timeWords(20, 21, "ml")).toBe("രാത്രി എട്ട് ഇരുപത്തിയൊന്നിന്");
    expect(timeWords(9, 5, "en")).toBe("nine oh five in the morning");
    expect(timeWords(12, 0, "en")).toBe("twelve noon");
    expect(timeWords(21, 40, "en")).toBe("nine forty at night");
  });
  it("has a word for every number up to 99", () => {
    for (let n = 1; n < 100; n++) {
      expect(numberWords(n, "ml"), String(n)).toMatch(/^[\u0d00-\u0d7f]+്$/);
      expect(numberWords(n, "en"), String(n)).toMatch(/^[a-z-]+$/);
    }
    expect(numberWords(25, "ml")).toBe("ഇരുപത്തിയഞ്ച്");
    expect(numberWords(93, "ml")).toBe("തൊണ്ണൂറ്റിമൂന്ന്");
  });
  it("reads a whole line", () => {
    expect(spokenWords("“ഗ്രന്ഥശാല ദിനം” പരിപാടിക്ക് 9:45 AM-ന് ഇറങ്ങണം.", "ml")).toBe("ഗ്രന്ഥശാല ദിനം പരിപാടിക്ക് രാവിലെ ഒമ്പതേമുക്കാലിന് ഇറങ്ങണം.");
    expect(spokenWords("“25-ാം വാർഷികം” 3 പേർ", "ml")).toBe("ഇരുപത്തിയഞ്ചാം വാർഷികം മൂന്ന് പേർ");
    expect(spokenWords("We leave at 9:45 AM for “Ward 12 meeting”.", "en")).toBe("We leave at nine forty-five in the morning for Ward twelve meeting.");
    // What it does not know it leaves alone.
    expect(spokenWords("NH 544, 2026, 1.5 km, 12/3, 25th year", "en")).toBe("NH 544, 2026, 1.5 km, 12/3, 25th year");
  });
  it("gives no orders to the voice model, and no line without end", () => {
    expect(spokenWords("Visit <laugh> |x| <|end|>", "en")).toBe("Visit laugh x end");
    expect(spokenWords("a ".repeat(400), "en").length).toBeLessThanOrEqual(240);
  });
});
