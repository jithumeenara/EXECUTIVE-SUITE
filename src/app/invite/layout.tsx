import type { ReactNode } from "react";
import { Suspense } from "react";
import { LanguageProvider } from "@/i18n/provider";

/** The invitation page gets the chosen language (EN / മ) too. */
export default function InviteLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <LanguageProvider>{children}</LanguageProvider>
    </Suspense>
  );
}
