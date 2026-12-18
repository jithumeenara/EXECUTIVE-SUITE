import { describe, expect, it } from "vitest";
import { sayRefusal } from "@/lib/refusal-words";
import { refusals as en } from "@/i18n/dictionaries/en/refusals";
import { refusals as ml } from "@/i18n/dictionaries/ml/refusals";

describe("server refusals in the chosen language", () => {
  it("a known sentence is said in Malayalam; English stays English", () => {
    expect(sayRefusal("This programme no longer exists.", en, ml)).toBe("ഈ പരിപാടി ഇപ്പോൾ ഇല്ല.");
    expect(sayRefusal("This programme no longer exists.", en, en)).toBe("This programme no longer exists.");
  });

  it("a sentence with a changing part keeps that part", () => {
    expect(sayRefusal("Anu has no login linked, so the card cannot be sent.", en, ml)).toBe("Anu-ന് ലോഗിൻ ലിങ്ക് ചെയ്തിട്ടില്ല, അതിനാൽ കാർഡ് അയയ്ക്കാനാവില്ല.");
    expect(sayRefusal("Cannot change from Draft to Completed.", en, ml)).toBe("Draft എന്നതിൽ നിന്ന് Completed ആക്കാനാവില്ല.");
    expect(sayRefusal("Title is required.", en, ml)).toBe("Title നൽകണം.");
  });

  it("an unknown sentence is never lost", () => {
    expect(sayRefusal("Something nobody wrote down.", en, ml)).toBe("Something nobody wrote down.");
    expect(sayRefusal("", en, ml)).toBe("");
  });

  it("every Malayalam entry keeps the same changing parts", () => {
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      const parts = (s: string) => (s.match(/\{[ab]\}/g) ?? []).sort().join();
      expect(parts(ml[k]), k).toBe(parts(en[k]));
    }
  });
});
