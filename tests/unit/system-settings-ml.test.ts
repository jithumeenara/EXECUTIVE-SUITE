import { describe, expect, it } from "vitest";
import { SETTING_SECTIONS } from "@/lib/system-settings-defs";
import { SECTIONS_ML, sectionsIn } from "@/lib/system-settings-ml";

describe("System configuration in Malayalam", () => {
  it("has words for every section, field, check message and option", () => {
    for (const s of SETTING_SECTIONS) {
      const m = SECTIONS_ML[s.id];
      expect(m, s.id).toBeDefined();
      for (const f of s.fields) {
        const fm = m.fields[f.key];
        expect(fm?.label, f.key).toBeTruthy();
        if (f.hint) expect(fm.hint, `${f.key} hint`).toBeTruthy();
        if (f.pattern) expect(fm.message, `${f.key} message`).toBeTruthy();
        for (const o of f.options ?? []) expect(fm.options?.[o.value], `${f.key} ${o.value}`).toBeTruthy();
      }
      expect(Object.keys(m.fields).sort()).toEqual(s.fields.map((f) => f.key).sort());
    }
    expect(Object.keys(SECTIONS_ML).sort()).toEqual(SETTING_SECTIONS.map((s) => s.id).sort());
  });

  it("keeps keys, kinds and checks; only the words change", () => {
    const ml = sectionsIn("ml");
    ml.forEach((s, i) => {
      const en = SETTING_SECTIONS[i];
      expect(s.id).toBe(en.id);
      s.fields.forEach((f, j) => {
        expect(f.key).toBe(en.fields[j].key);
        expect(f.kind).toBe(en.fields[j].kind);
        expect(f.max).toBe(en.fields[j].max);
        expect(f.pattern?.regex).toBe(en.fields[j].pattern?.regex);
        expect(f.options?.map((o) => o.value)).toEqual(en.fields[j].options?.map((o) => o.value));
      });
    });
    expect(sectionsIn("en")).toBe(SETTING_SECTIONS);
  });
});
