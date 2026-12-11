// Languages of the app: English (default) and Malayalam. Shared by server and client code.
// The choice lives in a cookie (works before sign-in) and is also kept on the account
// (User.locale), for Telegram messages and alerts once those are translated.

export const LOCALES = ["en", "ml"] as const;
export type Locale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE = "es-lang";

export function isLocale(value: unknown): value is Locale {
  return typeof value === "string" && (LOCALES as readonly string[]).includes(value);
}

/** Fills {name} placeholders: fmt("Hello {name}", { name: "Jithu" }). Unknown names stay as they are. */
export function fmt(template: string, vars: Record<string, string | number> = {}): string {
  return template.replace(/\{(\w+)\}/g, (whole, key: string) => (Object.hasOwn(vars, key) ? String(vars[key]) : whole));
}

/** Same shape as the English dictionary, every leaf a string (so Malayalam cannot miss a key). */
export type Strings<T> = { [K in keyof T]: T[K] extends string ? string : Strings<T[K]> };
