"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authClient } from "@/lib/auth-client";
import { Alert, buttonClass } from "@/components/ui";

const input =
  "block h-12 w-full rounded-lg border border-line-strong bg-surface px-3 text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100";

export function ResetForm() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const linkError = params.get("error");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [pending, setPending] = useState(false);

  if (linkError || !token) {
    return (
      <div className="space-y-4">
        <Alert tone="danger">This reset link is not valid any more. Links work once, for 30 minutes.</Alert>
        <Link href="/login/forgot" className={buttonClass("primary", "md", "w-full")}>
          Ask for a new link
        </Link>
      </div>
    );
  }
  if (done) {
    return (
      <div className="space-y-4">
        <Alert tone="success">Password changed. Sign in with your new password.</Alert>
        <Link href="/login" className={buttonClass("primary", "md", "w-full")}>
          Sign in
        </Link>
      </div>
    );
  }
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const newPassword = String(fd.get("newPassword") ?? "");
        if (newPassword.length < 12) return setError("Use at least 12 characters.");
        if (newPassword !== fd.get("confirm")) return setError("The passwords do not match.");
        setPending(true);
        setError(null);
        const res = await authClient.resetPassword({ newPassword, token });
        setPending(false);
        if (res.error) {
          const msg = res.error.message ?? "";
          return setError(
            /breach/i.test(msg) ? msg : res.error.status === 429 ? "Too many attempts. Please wait a minute." : "This reset link is not valid any more. Ask for a new link.",
          );
        }
        setDone(true);
      }}
    >
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="space-y-1.5">
        <label htmlFor="newPassword" className="block text-sm font-semibold text-ink-soft">
          New password
        </label>
        <input id="newPassword" name="newPassword" type="password" autoComplete="new-password" minLength={12} required className={input} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="confirm" className="block text-sm font-semibold text-ink-soft">
          Repeat new password
        </label>
        <input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required className={input} />
      </div>
      <button type="submit" disabled={pending} className={buttonClass("primary", "md", "h-12 w-full text-base")}>
        {pending ? "Saving…" : "Save new password"}
      </button>
    </form>
  );
}
