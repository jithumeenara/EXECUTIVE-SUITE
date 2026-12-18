// The language of a person's Telegram messages (pure): Malayalam, English or both on one line.
// Accounts choose in Settings → Telegram (none chosen: the app language). Staff messages (day sheet,
// trips, "is it over?") follow the choice made for that person, by them or the office; with none, both
// languages, as they always came.
import { longDay, shortDay } from "@/i18n/dates";

export const TG_LANGS = ["ml", "en", "both"] as const;
export type TgLang = (typeof TG_LANGS)[number];

const isLang = (v: unknown): v is TgLang => typeof v === "string" && (TG_LANGS as readonly string[]).includes(v);

/** A form value: one of the three choices, or null (empty or anything else). */
export const langOrNull = (v: unknown): TgLang | null => (isLang(v) ? v : null);

/** The words in the chosen language; both: Malayalam first, then English. */
export const say =
  (lang: TgLang) =>
  (ml: string, en: string): string =>
    lang === "ml" ? ml : lang === "en" ? en : `${ml} · ${en}`;

/** Longer text (a paragraph each): both languages as two paragraphs. */
export const sayLong =
  (lang: TgLang) =>
  (ml: string, en: string): string =>
    lang === "ml" ? ml : lang === "en" ? en : `${ml}\n\n${en}`;

export const accountLang = (u: { telegramLanguage: string | null; locale: string }): TgLang =>
  isLang(u.telegramLanguage) ? u.telegramLanguage : u.locale === "ml" ? "ml" : "en";

export const staffLang = (d: { telegramLanguage: string | null }, user: { telegramLanguage: string | null } | null): TgLang =>
  isLang(user?.telegramLanguage) ? user.telegramLanguage : isLang(d.telegramLanguage) ? d.telegramLanguage : "both";

/** The app language used for words from the dictionaries (both: Malayalam, with English beside it). */
export const tgLocale = (lang: TgLang) => (lang === "en" ? "en" : "ml");

export const tgDay = (d: Date, lang: TgLang) => say(lang)(shortDay(d, "ml"), shortDay(d, "en"));
export const tgLongDay = (d: Date, lang: TgLang) => say(lang)(longDay(d, "ml"), longDay(d, "en"));
