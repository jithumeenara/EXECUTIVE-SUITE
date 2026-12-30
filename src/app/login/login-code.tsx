"use client";

import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { useT } from "@/i18n/client";
import { markJustIn } from "@/lib/just-in";

/** The second step: the 6 digits of the code app, or one of the spare codes. */
export function LoginCode({ onRestart }: { onRestart: () => void }) {
  const t = useT();
  const w = t.login;
  const [spare, setSpare] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const code = String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s/g, "");
    setBusy(true);
    setProblem(null);
    try {
      const { error } = await authClient.$fetch<unknown>(spare ? "/two-factor/verify-backup-code" : "/two-factor/verify-totp", { method: "POST", body: { code } });
      if (!error) {
        // A full page load: moving on and refreshing at the same time could leave the page empty, and nothing
        // kept in this browser from the login before stays.
        markJustIn();
        window.location.replace("/");
        return;
      }
      const c = (error as { code?: string }).code ?? "";
      // The step is over (10 minutes, or 5 wrong codes): the password is asked again.
      if (c === "INVALID_TWO_FACTOR_COOKIE" || c === "TOO_MANY_ATTEMPTS_REQUEST_NEW_CODE") setProblem(w.codeOver);
      else if (c === "ACCOUNT_TEMPORARILY_LOCKED") setProblem(w.codeLocked);
      else if (error.status === 429) setProblem(w.tooMany);
      else if (error.status === 401 || error.status === 400) setProblem(w.codeWrong);
      else setProblem(w.failed);
    } catch {
      setProblem(w.failed);
    }
    setBusy(false);
  }

  return (
    <form className="form" method="post" onSubmit={submit} aria-busy={busy || undefined}>
      <div className="field">
        <label htmlFor="code">{spare ? w.spareCode : w.code}</label>
        <input key={spare ? "spare" : "app"} id="code" name="code" className="input" autoFocus autoComplete={spare ? "off" : "one-time-code"} inputMode={spare ? "text" : "numeric"} autoCapitalize="none" spellCheck={false} required maxLength={spare ? 20 : 7} aria-invalid={problem === w.codeWrong || undefined} />
      </div>
      {problem ? (
        <p className="form-answer is-error" role="alert">
          {problem}
        </p>
      ) : null}
      <button type="submit" className="btn-big btn-pri" disabled={busy}>
        {busy ? w.working : w.submit}
      </button>
      <button
        type="button"
        className="btn-big btn-sec"
        disabled={busy}
        onClick={() => {
          setSpare(!spare);
          setProblem(null);
        }}
      >
        {spare ? w.useApp : w.useSpare}
      </button>
      <button type="button" className="btn-big btn-sec" disabled={busy} onClick={onRestart}>
        {w.restart}
      </button>
    </form>
  );
}
