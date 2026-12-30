"use client";

import { useState, useSyncExternalStore, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { Icon } from "@/components/ui/icons";
import { useT } from "@/i18n/client";
import { markJustIn } from "@/lib/just-in";
import { LoginCode } from "./login-code";

type Problem = "wrong" | "locked" | "off" | "tooMany" | "failed";

function problemOf(error: { code?: string; status?: number } | null): Problem {
  if (!error) return "failed";
  if (error.status === 429) return "tooMany";
  if (error.code === "ACCOUNT_LOCKED") return "locked";
  if (error.code === "SWITCHED_OFF") return "off";
  if (error.status === 401 || error.code === "INVALID_USERNAME_OR_PASSWORD") return "wrong";
  return "failed";
}

const noChange = () => () => {};

/** User name and password. The button locks on the first tap until the server answers. */
export function LoginForm() {
  const t = useT();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Problem | null>(null);
  const [second, setSecond] = useState(false);
  const [shown, setShown] = useState(false);
  // Until the page's script runs the button stays locked, so the browser never sends the form by
  // itself (that would put the password in the address).
  const ready = useSyncExternalStore(noChange, () => true, () => false);

  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy) return;
    const f = new FormData(e.currentTarget);
    setBusy(true);
    // The next password is not typed in the open because this one was looked at.
    setShown(false);
    setProblem(null);
    try {
      const { data, error } = await authClient.signIn.username({ username: String(f.get("username") ?? "").trim(), password: String(f.get("password") ?? "") });
      if (error) {
        setProblem(problemOf(error));
        setBusy(false);
        return;
      }
      if ((data as { twoFactorRedirect?: boolean } | null)?.twoFactorRedirect) {
        setBusy(false);
        setSecond(true);
        return;
      }
      // A full page load: moving on and refreshing at the same time could leave the page empty, and nothing
      // kept in this browser from the login before stays.
      markJustIn();
      window.location.replace("/");
    } catch {
      setProblem("failed");
      setBusy(false);
    }
  }

  if (second) return <LoginCode onRestart={() => setSecond(false)} />;
  return (
    <form className="form" method="post" onSubmit={submit} aria-busy={busy || undefined}>
      <div className="field">
        <label htmlFor="username">{t.login.username}</label>
        <span className="login-field">
          <Icon name="profile" />
          <input id="username" name="username" className="input" autoComplete="username" autoCapitalize="none" spellCheck={false} required maxLength={100} aria-invalid={problem === "wrong" || undefined} />
        </span>
      </div>
      <div className="field">
        <label htmlFor="password">{t.login.password}</label>
        <span className="login-field has-eye">
          <Icon name="lock" />
          <input id="password" name="password" type={shown ? "text" : "password"} className="input" autoComplete="current-password" autoCapitalize="none" spellCheck={false} required maxLength={128} aria-invalid={problem === "wrong" || undefined} />
          <button type="button" className="press" aria-label={shown ? t.login.hide : t.login.show} aria-pressed={shown} onClick={() => setShown(!shown)}>
            <Icon name={shown ? "eyeOff" : "eye"} />
          </button>
        </span>
      </div>
      {problem ? (
        <p className="form-answer is-error" role="alert">
          {t.login[problem]}
        </p>
      ) : null}
      <button type="submit" className="btn-big btn-pri" disabled={busy || !ready}>
        {busy ? <i className="login-spin" aria-hidden="true" /> : null}
        {busy ? t.login.working : t.login.submit}
      </button>
    </form>
  );
}
