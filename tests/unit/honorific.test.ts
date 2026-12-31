import { describe, expect, it } from "vitest";
import { greetText } from "@/lib/alert-text";
import { callName, honorWord, isHonorific, mlCase, nameWithHonor, ownHonorific } from "@/lib/honorific";
import { checkMember } from "@/lib/member-input";

describe("how the member is called", () => {
  it("takes Sir, Madam or a word of the office's own", () => {
    const h = ownHonorific("സഖാവ്", "Comrade")!;
    expect(h).toBe("own:സഖാവ്|Comrade");
    expect([honorWord(h, "ml"), honorWord(h, "en"), honorWord("sir", "ml"), honorWord("madam", "en")]).toEqual(["സഖാവ്", "Comrade", "സാർ", "Madam"]);
    // One language stands for both.
    expect(ownHonorific("", "Comrade")).toBe("own:Comrade|Comrade");
    expect(ownHonorific("സഖാവ്", "")).toBe("own:സഖാവ്|സഖാവ്");
    for (const bad of ["", "own:", "own:a", "own:a|", "own:a|b|c", "own:<b>x</b>|x", "own:{to}|x", "own:1|2", `own:${"a".repeat(31)}|a`, "lord", null, 3]) expect(isHonorific(bad), String(bad)).toBe(false);
    expect(ownHonorific("a|b", "c")).toBeNull();
    expect(ownHonorific("", "")).toBeNull();
  });

  it("bends the word as Malayalam does", () => {
    const both = (w: string) => [mlCase(w, "to"), mlCase(w, "for")];
    expect(both("സാർ")).toEqual(["സാറിനെ", "സാറിന്"]);
    // As an older keyboard writes it.
    expect(both("സാര\u0d4d\u200d")).toEqual(["സാറിനെ", "സാറിന്"]);
    expect(ownHonorific("സാര\u0d4d\u200d", "")).toBe("own:സാർ|സാർ");
    expect(both("മാഡം")).toEqual(["മാഡത്തിനെ", "മാഡത്തിന്"]);
    expect(both("സഖാവ്")).toEqual(["സഖാവിനെ", "സഖാവിന്"]);
    expect(both("മനോജ്")).toEqual(["മനോജിനെ", "മനോജിന്"]);
    expect(both("ചേട്ടൻ")).toEqual(["ചേട്ടനെ", "ചേട്ടന്"]);
    expect(both("ചേച്ചി")).toEqual(["ചേച്ചിയെ", "ചേച്ചിക്ക്"]);
    expect(both("ചിത്തു")).toEqual(["ചിത്തുവിനെ", "ചിത്തുവിന്"]);
    expect(both("ലത")).toEqual(["ലതയെ", "ലതയ്ക്ക്"]);
    expect(both("Comrade")).toEqual(["Comrade-നെ", "Comrade-ന്"]);
  });

  it("puts it with the name people use", () => {
    expect(nameWithHonor("K. Manoj Kumar", "sir", "en")).toBe("Manoj Sir");
    expect(nameWithHonor("കെ. മനോജ് കുമാർ", "sir", "ml")).toBe("മനോജ് സാർ");
    expect(nameWithHonor("എസ് മനോജ്", "own:സഖാവ്|Comrade", "ml")).toBe("സഖാവ് മനോജ്");
    expect(nameWithHonor("Manoj", "own:സഖാവ്|Comrade", "en")).toBe("Comrade Manoj");
    expect(nameWithHonor("Manoj", "own:ചേട്ടൻ|Chettan", "en")).toBe("Manoj Chettan");
    expect([callName("Dr. P. K. Latha"), callName("AK"), callName("ഡോ. ലത")]).toEqual(["Latha", "AK", "ലത"]);
  });

  it("is saved from the form's own two fields only", () => {
    const good = { name: "Manoj", post: "MLA", designation: "", seat: "Chavara", from: "2026-05-24", to: "2031-05-23" };
    expect(checkMember({ ...good, honorific: "own", honorificMl: " സഖാവ് ", honorificEn: "Comrade" })).toMatchObject({ ok: true, value: { honorific: "own:സഖാവ്|Comrade" } });
    expect(checkMember({ ...good, honorific: "own", honorificMl: "", honorificEn: "" })).toEqual({ ok: false, say: "honorificWord", fields: ["honorificMl"] });
    expect(checkMember({ ...good, honorific: "own", honorificMl: "<b>", honorificEn: "" })).toMatchObject({ ok: false, say: "honorificWord" });
    // A web address is no word: Telegram would make a link of it.
    for (const bad of ["evil.com", "t.me", "Dr.Sir"]) expect(checkMember({ ...good, honorific: "own", honorificMl: "സഖാവ്", honorificEn: bad })).toMatchObject({ ok: false, say: "honorificWord" });
    expect(checkMember({ ...good, honorific: "own", honorificMl: "സഖാവ്", honorificEn: "Adv. Sir" })).toMatchObject({ ok: true });
    // The whole code typed into the field of the choice is no choice.
    expect(checkMember({ ...good, honorific: "own:a|b" })).toEqual({ ok: false, say: "invalid", fields: ["honorific"] });
  });

  it("stands in the messages too", () => {
    const facts = { gc: "late", gh: "own:സഖാവ്|Comrade", gw: "Library", gn: 10, gv: 0 };
    const office = { honorific: null, name: "Anu", outside: false, id: "x", leader: true };
    expect(greetText(facts, { ...office, locale: "ml" })!.join(" ")).toContain("സഖാവിനെയോ കൂടെയുള്ളവരെയോ വിളിച്ച്");
    expect(greetText(facts, { ...office, locale: "en" })!.join(" ")).toMatch(/Comrade reached[\s\S]*call Comrade or the people/);
    expect(greetText(facts, { ...office, honorific: "own:സഖാവ്|Comrade", locale: "en" })![0]).toContain("Comrade");
  });
});
