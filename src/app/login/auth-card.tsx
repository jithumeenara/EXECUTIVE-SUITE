"use client";

import type { ReactNode } from "react";
import { Logo } from "@/components/logo";
import { LanguageToggle } from "@/components/language-toggle";
import { useT } from "@/i18n/client";

/** The card around every sign-in page, with the EN / മ switch above it. */
export function AuthCard({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) {
  const t = useT();
  return (
    <main className="flex min-h-dvh items-center justify-center bg-canvas px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center justify-between gap-3">
          <Logo />
          <LanguageToggle />
        </div>
        <div className="rounded-card border border-line bg-surface p-6 shadow-card sm:p-8">
          <h1 className="text-xl font-bold">{title}</h1>
          {subtitle && <p className="mb-5 mt-1 text-sm text-muted">{subtitle}</p>}
          {children}
        </div>
        <p className="mt-6 text-center text-xs text-muted">{t.login.footer}</p>
      </div>
    </main>
  );
}
