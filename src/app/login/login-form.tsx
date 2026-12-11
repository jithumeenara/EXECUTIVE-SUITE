"use client";

import { useState } from "react";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";
import { Alert, buttonClass } from "@/components/ui";

const input =
  "block h-12 w-full rounded-lg border border-line-strong bg-surface px-3 text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100";

export function LoginForm() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setPending(true);
    const fd = new FormData(e.currentTarget);
    const next = safeNext(new URLSearchParams(window.location.search).get("next"));
    const { data, error } = await authClient.signIn.email({
      email: String(fd.get("email") ?? "").trim(),
      password: String(fd.get("password") ?? ""),
      rememberMe: fd.get("remember") === "on",
    });
    if (error) {
      setPending(false);
      setError(
        error.status === 423
          ? (error.message ?? "Too many wrong passwords. Sign-in for this account is locked for 15 minutes.")
          : error.status === 429
            ? "Too many attempts. Please wait a minute and try again."
            : !error.status || error.status >= 500
              ? "Sign-in is not available right now (a server problem, not your password). Try again in a minute; if it keeps happening, tell the administrator."
              : "Email or password is incorrect.",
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
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required className={input} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="password" className="block text-sm font-semibold text-ink-soft">
          Password
        </label>
        <input id="password" name="password" type="password" autoComplete="current-password" required className={input} />
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex items-center gap-2 text-sm text-ink-soft">
          <input type="checkbox" name="remember" defaultChecked className="size-4 accent-brand-600" />
          Keep me signed in on this device
        </label>
        <Link href="/login/forgot" className="text-sm font-semibold text-brand-700 hover:underline">
          Forgot password?
        </Link>
      </div>
      <button type="submit" disabled={pending} className={buttonClass("primary", "md", "h-12 w-full text-base")}>
        {pending ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}
