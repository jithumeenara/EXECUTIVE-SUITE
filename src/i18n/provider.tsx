import type { ReactNode } from "react";
import { I18nProvider } from "./client";
import { dictionaryFor, getLocale } from "./server";

/**
 * Server part of the language provider: reads the choice and wraps the page. It sits inside a
 * <Suspense> in the layouts (reading the cookie is request-time data).
 */
export async function LanguageProvider({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <I18nProvider locale={locale} t={dictionaryFor(locale)}>
      <div lang={locale} className="contents">
        {children}
      </div>
    </I18nProvider>
  );
}
