import { Suspense, type ReactNode } from "react";
import { LanguageProvider } from "@/i18n/client";
import { clientWords } from "@/lib/client-words";
import { dictionaryFor, getLocale } from "@/i18n/server";

// The sign-in page has no menu; it carries its own language switch.
export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<div className="login-page" />}>
      <WithLanguage>{children}</WithLanguage>
    </Suspense>
  );
}

async function WithLanguage({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <LanguageProvider locale={locale} t={clientWords(dictionaryFor(locale), null)}>
      <div lang={locale}>{children}</div>
    </LanguageProvider>
  );
}
