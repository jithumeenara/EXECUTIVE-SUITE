"use client";

import { createContext, use, type ReactNode } from "react";
import { DEFAULT_LOCALE, type Locale } from "./index";
import { en, type Dictionary } from "./dictionaries/en";

const I18n = createContext<{ locale: Locale; t: Dictionary }>({ locale: DEFAULT_LOCALE, t: en });

/** Gives client components the words for the chosen language (set by the server from the cookie). */
export function I18nProvider({ locale, t, children }: { locale: Locale; t: Dictionary; children: ReactNode }) {
  return <I18n value={{ locale, t }}>{children}</I18n>;
}

export function useT(): Dictionary {
  return use(I18n).t;
}

export function useLocale(): Locale {
  return use(I18n).locale;
}
