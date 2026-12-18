import type { ReactNode } from "react";
import { I18nProvider } from "./client";
import { clientDictionary, getLocale } from "./server";
import { getCurrentUser } from "@/lib/authz";
import { seesGlobalAdmin } from "@/lib/hidden-admin";

/**
 * Server part of the language provider: reads the choice and wraps the page. It sits inside a
 * <Suspense> in the layouts (reading the cookie is request-time data). Words only the Global
 * Administrator sees are left out for everybody else (src/i18n/client-words.ts).
 */
export async function LanguageProvider({ children }: { children: ReactNode }) {
  const [locale, user] = await Promise.all([getLocale(), getCurrentUser()]);
  const ga = seesGlobalAdmin(user?.role);
  const t = clientDictionary(locale, ga);
  return (
    <I18nProvider locale={locale} t={t} english={locale === "en" ? t.refusals : clientDictionary("en", ga).refusals}>
      <div lang={locale} className="contents">
        {children}
      </div>
    </I18nProvider>
  );
}
