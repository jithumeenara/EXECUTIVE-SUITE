import "server-only";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "./locale";
import { en, type Dictionary } from "./dictionaries/en";
import { ml } from "./dictionaries/ml";

const DICTIONARIES: Record<Locale, Dictionary> = { en, ml };

/** The language chosen in this browser (cookie), else English. Reading it makes the render dynamic. */
export async function getLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export function dictionaryFor(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}

/** The words for this request: `const t = await getDictionary()`. */
export async function getDictionary(): Promise<Dictionary> {
  return dictionaryFor(await getLocale());
}
