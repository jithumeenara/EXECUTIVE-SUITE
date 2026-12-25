import { Suspense, type ReactNode } from "react";
import { LanguageProvider } from "@/i18n/client";
import { clientWords } from "@/lib/client-words";
import { LoginScene } from "./login-scene";
import "./login.css";
import { dictionaryFor, getLocale } from "@/i18n/server";

// The sign-in page has no menu; it carries its own language switch. The picture behind it waits for
// nothing, so it is there at once.
export default function LoginLayout({ children }: { children: ReactNode }) {
  return (
    <div className="login-page">
      <LoginScene />
      <Suspense fallback={null}>
        <WithLanguage>{children}</WithLanguage>
      </Suspense>
    </div>
  );
}

async function WithLanguage({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  return (
    <LanguageProvider locale={locale} t={clientWords(dictionaryFor(locale), null)}>
      <div lang={locale} className="login-in">{children}</div>
    </LanguageProvider>
  );
}
