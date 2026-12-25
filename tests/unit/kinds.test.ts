import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { kindName, kindOfName, toChoose, withKinds } from "@/lib/kinds";
import { checkProgramme } from "@/lib/programme-rules";

const rows = [
  { code: "official", name: null, active: true },
  { code: "wedding", name: "Marriage", active: true },
  { code: "k_1", name: "Temple festival", active: false },
  { code: "private", name: null, active: true },
];
describe("the office's own types", () => {
  it("puts typed names into the words of both languages and leaves the others", () => {
    for (const t of [en, ml]) {
      const own = withKinds(t, rows);
      expect(kindName(own, "wedding")).toBe("Marriage");
      expect(kindName(own, "official")).toBe(t.prog.kinds.official);
      expect(kindName(own, "constructor")).toBe("–");
    }
    expect(en.prog.kinds.wedding).toBe("Wedding");
  });
  it("offers the active ones, and the one a programme has already", () => {
    expect(toChoose(rows)).toEqual(["official", "wedding", "private"]);
    expect(toChoose(rows, "k_1")).toContain("k_1");
  });
  it("finds a type by its name in either language, whatever the case", () => {
    expect(kindOfName(rows, "marriage", [en, ml])?.code).toBe("wedding");
    expect(kindOfName(rows, ml.prog.kinds.official, [en, ml])?.code).toBe("official");
    // Renamed: the app's old word is free again.
    expect(kindOfName(rows, "Wedding", [en, ml])).toBeUndefined();
  });
  it("a programme takes only a type of the list", () => {
    const form = { kind: "k_1", title: "x", date: "2027-01-10", start: "10:00" };
    expect(checkProgramme(form, ["official", "k_1"]).ok).toBe(true);
    expect(checkProgramme(form, ["official"])).toMatchObject({ ok: false, fields: ["kind"] });
  });
});
