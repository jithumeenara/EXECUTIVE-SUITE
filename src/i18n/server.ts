import "server-only";
import { cookies } from "next/headers";
import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, type Locale } from "./index";
import { en, type ClientDictionary, type Dictionary } from "./dictionaries/en";
import { ml } from "./dictionaries/ml";
import { clientWords } from "./client-words";

const DICTIONARIES: Record<Locale, Dictionary> = { en, ml };

/** The language chosen in this browser (cookie), else English. Reading it makes the render dynamic. */
export async function getLocale(): Promise<Locale> {
  const value = (await cookies()).get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
}

export function dictionaryFor(locale: Locale): Dictionary {
  return DICTIONARIES[locale];
}

/** What the browser gets: without the areas only the server uses. */
export function clientDictionary(locale: Locale, forGlobalAdmin: boolean): ClientDictionary {
  return clientWords(DICTIONARIES[locale], forGlobalAdmin);
}

/** The words for this request: `const t = await getDictionary()`. */
export async function getDictionary(): Promise<Dictionary> {
  return dictionaryFor(await getLocale());
}
