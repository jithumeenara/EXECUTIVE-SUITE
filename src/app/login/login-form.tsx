"use client";

import { useState } from "react";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { toLoginEmail } from "@/lib/login-name";
import { safeNext } from "@/lib/safe-next";
import { Alert, buttonClass } from "@/components/ui";
import { useLocale, useT } from "@/i18n/client";

const input =
  "block h-12 w-full rounded-lg border border-line-strong bg-surface px-3 text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100";

export function LoginForm() {
  const t = useT();
  const locale = useLocale();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const fd = new FormData(e.currentTarget);
    const next = safeNext(new URLSearchParams(window.location.search).get("next"));
    const { data, error } = await authClient.signIn.email({
      // Staff without an email type their user name.
      email: toLoginEmail(String(fd.get("email") ?? "")),
      password: String(fd.get("password") ?? ""),
      rememberMe: fd.get("remember") === "on",
    });
    if (error) {
      setPending(false);
      setError(
        error.status === 423
          ? // The server's English message names the exact time the lock ends.
            locale === "en" && error.message ? error.message : t.login.locked
          : error.code === "LOGIN_ENDED"
            ? t.login.ended
          : error.status === 429
            ? t.login.tooMany
            : !error.status || error.status >= 500
              ? t.login.serverDown
              : t.login.wrong,
      );
      return;
    }
    if (data && "twoFactorRedirect" in data && data.twoFactorRedirect) return; // handled by onTwoFactorRedirect
    window.location.href = next;
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-sm font-semibold text-ink-soft">
          {t.login.email}
        </label>
        <input id="email" name="email" type="text" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="username" required className={input} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="password" className="block text-sm font-semibold text-ink-soft">
          {t.login.password}
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={input} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm text-ink-soft">
          <input type="checkbox" name="remember" defaultChecked className="size-4 accent-fill" />
          {t.login.remember}
        </label>
        <Link href="/login/forgot" className="text-sm font-semibold text-brand-700 hover:underline">
          {t.login.forgot}
        </Link>
      </div>
      <button type="submit" disabled={pending} className={buttonClass("primary", "md", "h-12 w-full text-base")}>
        {pending ? t.login.submitting : t.login.submit}
      </button>
    </form>
  );
}
