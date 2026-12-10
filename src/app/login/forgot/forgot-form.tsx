"use client";

import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { Alert, buttonClass } from "@/components/ui";

const input =
  "block h-12 w-full rounded-lg border border-line-strong bg-surface px-3 text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100";

export function ForgotForm() {
  const [state, setState] = useState<"idle" | "sent" | "limited">("idle");
  const [pending, setPending] = useState(false);
  if (state === "sent") {
    return <Alert tone="success">If an account uses that email, a reset link is on its way. Check your inbox and spam folder.</Alert>;
  }
  return (
    <form
      className="space-y-4"
      noValidate
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        const email = String(new FormData(e.currentTarget).get("email") ?? "").trim();
        const { error } = await authClient.requestPasswordReset({ email, redirectTo: "/login/reset" });
        setPending(false);
        // Same answer whether or not the account exists.
        setState(error?.status === 429 ? "limited" : "sent");
      }}
    >
      {state === "limited" && <Alert tone="danger">Too many requests. Please wait ten minutes and try again.</Alert>}
      <div className="space-y-1.5">
        <label htmlFor="email" className="block text-sm font-semibold text-ink-soft">
          Email
        </label>
        <input id="email" name="email" type="email" autoComplete="username" required className={input} />
      </div>
      <button type="submit" disabled={pending} className={buttonClass("primary", "md", "h-12 w-full text-base")}>
        {pending ? "Sending…" : "Send reset link"}
      </button>
    </form>
  );
}
