import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { inLanguage } from "@/lib/form-words";
import { contactField, readContacts } from "@/lib/programme-contacts";

const E = en.programmeForm.errors;
const M = ml.programmeForm.errors;

describe("a refused programme form in the person's language", () => {
  it("turns the message and every field into Malayalam", () => {
    expect(inLanguage({ error: E.fields, fieldErrors: { title: E.title, "contact.0.name": E.contactName } }, E, M)).toEqual({
      error: M.fields,
      fieldErrors: { title: M.title, "contact.0.name": M.contactName },
    });
  });

  it("keeps an unknown sentence, and everything in English, as it is", () => {
    const odd = { error: "Something new.", fieldErrors: { title: "Use at most 200 characters." } };
    expect(inLanguage(odd, E, M)).toEqual(odd);
    expect(inLanguage({ error: E.fields }, E, E)).toEqual({ error: E.fields });
    expect(inLanguage({ ok: true }, E, M)).toEqual({ ok: true });
  });

  // The words are matched exactly: if a rule is reworded, its entry here must be too.
  it("knows the words the rules really use", () => {
    const form = new FormData();
    form.set(contactField(0, "phone"), "94470 00001");
    form.set(contactField(1, "name"), "A");
    form.set(contactField(1, "phone"), "call me");
    expect(readContacts(form)).toEqual({ fieldErrors: { [contactField(0, "name")]: E.contactName, [contactField(1, "phone")]: E.phone } });
    const code = ["src/app/(app)/programmes/actions.ts", "src/server/attachments.ts", "src/lib/forms.ts"].map((f) => readFileSync(f, "utf8")).join("\n");
    for (const words of [E.contactDetails, E.titleLetters, E.endAfter, E.tooLong, E.venue, E.needsApproval, E.otherExecutive, E.askPa, E.dayToCome, E.changed, E.gone, E.invitation, E.option, E.fields, E.wrong, E.fileEmpty, E.fileBig, E.fileType, E.filePdf, E.filePhoto, E.clashReason]) {
      expect(code, words).toContain(words);
    }
  });
});
