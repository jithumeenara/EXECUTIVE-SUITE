"use client";

import { useState } from "react";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { safeNext } from "@/lib/safe-next";
import { Alert, buttonClass } from "@/components/ui";

const input =
  "block h-12 w-full rounded-lg border border-line-strong bg-surface px-3 text-center text-lg tracking-[0.3em] text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100";

export function TwoFactorForm() {
  const [useBackup, setUseBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setPending(true);
    setError(null);
    const fd = new FormData(e.currentTarget);
    const code = String(fd.get("code") ?? "").replace(/\s/g, "");
    const trustDevice = fd.get("trust") === "on";
    const res = useBackup
      ? await authClient.twoFactor.verifyBackupCode({ code, trustDevice })
      : await authClient.twoFactor.verifyTotp({ code, trustDevice });
    if (res.error) {
      setPending(false);
      setError(res.error.status === 429 ? "Too many attempts. Please wait and try again." : "That code is not valid. Check the time on your phone and try again.");
      return;
    }
    window.location.href = safeNext(new URLSearchParams(window.location.search).get("next"));
  }

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="space-y-1.5">
        <label htmlFor="code" className="block text-sm font-semibold text-ink-soft">
          {useBackup ? "Backup code" : "Authentication code"}
        </label>
        <input
          id="code"
          name="code"
          required
          autoFocus
          autoComplete="one-time-code"
          inputMode={useBackup ? "text" : "numeric"}
          maxLength={useBackup ? 32 : 6}
          className={input}
        />
      </div>
      <label className="flex items-center gap-2 text-sm text-ink-soft">
        <input type="checkbox" name="trust" className="size-4 accent-brand-600" />
        Trust this device for 30 days
      </label>
      <button type="submit" disabled={pending} className={buttonClass("primary", "md", "h-12 w-full text-base")}>
        {pending ? "Checking…" : "Verify"}
      </button>
      <div className="flex justify-between text-sm">
        <button type="button" className="font-semibold text-brand-700 hover:underline" onClick={() => setUseBackup((v) => !v)}>
          {useBackup ? "Use authenticator code" : "Use a backup code"}
        </button>
        <Link href="/login" className="text-muted hover:text-ink">
          Back
        </Link>
      </div>
    </form>
  );
}
