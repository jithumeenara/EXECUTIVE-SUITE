import type { ReactNode } from "react";
import { Suspense } from "react";
import { LanguageProvider } from "@/i18n/provider";

/** Two-step set-up gets the chosen language (EN / മ) too. */
export default function SetupTwoStepLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense>
      <LanguageProvider>{children}</LanguageProvider>
    </Suspense>
  );
}
