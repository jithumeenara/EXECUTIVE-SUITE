// Two languages: English first, Malayalam for every word (EN | മ). The choice is the `es-lang`
// cookie of this browser; there are no language prefixes in addresses.
export const LOCALES = ["en", "ml"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "es-lang";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}
