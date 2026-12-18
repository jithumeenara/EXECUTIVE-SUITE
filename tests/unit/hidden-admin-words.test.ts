import { describe, expect, it } from "vitest";
import { clientWords } from "@/i18n/client-words";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";

// The words sent to the browser: nobody but the Global Administrator learns that the role exists.
describe("words in the browser", () => {
  for (const [name, dict] of [["en", en], ["ml", ml]] as const) {
    it(`${name}: no word about the Global Administrator for anybody else`, () => {
      const text = JSON.stringify(clientWords(dict, false));
      expect(text).not.toMatch(/global admin|ഗ്ലോബൽ/i);
      expect(text).not.toContain('"superadmin"');
      // The refusal only the Global Administrator can get (a role to hand over) stays out too.
      expect(text).not.toContain(dict.refusals.r222);
    });

    it(`${name}: the Global Administrator keeps every word`, () => {
      const words = clientWords(dict, true);
      expect(words.roles.superadmin).toBe(dict.roles.superadmin);
      expect(words.users.form.handOverButton).toBe(dict.users.form.handOverButton);
      expect(words.admin.user.handOver).toBe(dict.admin.user.handOver);
      expect(words.refusals.r222).toBe(dict.refusals.r222);
    });

    it(`${name}: everybody else keeps the other words`, () => {
      const words = clientWords(dict, false);
      expect(words.roles.admin).toBe(dict.roles.admin);
      expect(words.common.signOut).toBe(dict.common.signOut);
      expect(words.refusals).toEqual({ ...dict.refusals, r222: "" });
    });
  }
});
