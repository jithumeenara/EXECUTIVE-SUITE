import { describe, expect, it } from "vitest";
import { accountLang, langOrNull, say, staffLang, tgDay, tgLocale } from "@/lib/tg-lang";

describe("the language of Telegram messages", () => {
  it("says the words in Malayalam, English or both", () => {
    expect(say("ml")("എത്തി", "Arrived")).toBe("എത്തി");
    expect(say("en")("എത്തി", "Arrived")).toBe("Arrived");
    expect(say("both")("എത്തി", "Arrived")).toBe("എത്തി · Arrived");
  });

  it("an account follows its own choice, else the app language", () => {
    expect(accountLang({ telegramLanguage: null, locale: "ml" })).toBe("ml");
    expect(accountLang({ telegramLanguage: null, locale: "en" })).toBe("en");
    expect(accountLang({ telegramLanguage: "both", locale: "en" })).toBe("both");
    expect(accountLang({ telegramLanguage: "xx", locale: "fr" })).toBe("en"); // nothing unknown gets through
  });

  it("staff messages follow the choice made for the person; with none, both languages as before", () => {
    expect(staffLang({ telegramLanguage: null }, null)).toBe("both");
    expect(staffLang({ telegramLanguage: "ml" }, null)).toBe("ml");
    expect(staffLang({ telegramLanguage: null }, { telegramLanguage: null })).toBe("both"); // a login's app language does not change them
    expect(staffLang({ telegramLanguage: "ml" }, { telegramLanguage: "en" })).toBe("en");
    expect(staffLang({ telegramLanguage: null }, { telegramLanguage: "<b>" })).toBe("both");
  });

  it("reads only the three choices from a form", () => {
    expect(langOrNull("ml")).toBe("ml");
    expect(langOrNull("both")).toBe("both");
    expect(langOrNull("")).toBeNull();
    expect(langOrNull("<b>")).toBeNull();
  });

  it("dates in the chosen language", () => {
    const d = new Date("2026-12-18T12:00:00+05:30");
    expect(tgDay(d, "en")).toBe("Fri, 18 Dec");
    expect(tgDay(d, "both")).toMatch(/^.*ഡിസം.* · Fri, 18 Dec$/);
    expect(tgLocale("both")).toBe("ml");
  });
});
