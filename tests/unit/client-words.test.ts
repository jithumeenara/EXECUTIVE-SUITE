import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { clientWords } from "@/lib/client-words";

const TRACE = /global|superadmin|gaOnly|gaNote|notGa|"ga"|ഗ്ലോബൽ|അഡ്മിൻ|അഡ്മിന/i;

describe("words that go to the browser (DECISIONS 41)", () => {
  for (const [name, t] of [["en", en], ["ml", ml]] as const) {
    it(`${name}: nothing names the Global Admin for an office login or a visitor`, () => {
      for (const role of ["office", null] as const) expect(JSON.stringify(clientWords(t, role)).match(TRACE)).toBeNull();
    });
    it(`${name}: nor the choice of the office leader, which only the Global Admin has`, () => {
      const o = clientWords(t, "office");
      expect([o.people.officeLeaderHint, o.people.leaderReplace, o.refusals.leaderReplace]).toEqual([undefined, undefined, undefined]);
      expect(o.refusals.leaderMember).toBe(t.refusals.leaderMember);
    });
    it(`${name}: the Global Admin keeps every word, and an office login the ones it needs`, () => {
      expect(clientWords(t, "superadmin")).toBe(t);
      const o = clientWords(t, "office");
      expect(o.password.rule).toBeTruthy();
      expect(o.refusals.loginFixed).toBe(t.refusals.loginFixed);
      expect(o.people.addPerson).toBe(t.people.addPerson);
    });
  }
});
