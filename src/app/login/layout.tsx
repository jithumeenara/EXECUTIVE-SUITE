import { Suspense } from "react";
import { LanguageProvider } from "@/i18n/provider";

/** Sign-in pages get the chosen language (EN / മ) too; the switch is on the card. */
export default function LoginLayout({ children }: LayoutProps<"/login">) {
  return (
    <Suspense>
      <LanguageProvider>{children}</LanguageProvider>
    </Suspense>
  );
}
