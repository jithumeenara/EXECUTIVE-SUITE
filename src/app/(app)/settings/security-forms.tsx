"use client";

import { useState } from "react";
import QRCode from "qrcode";
import { authClient } from "@/lib/auth-client";
import { Alert, buttonClass } from "@/components/ui";
import { useT } from "@/i18n/client";
import type { ClientDictionary } from "@/i18n/dictionaries/en";

const input =
  "block h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-ink focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100";

function Field({ id, label, ...props }: { id: string; label: string } & React.ComponentProps<"input">) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-semibold text-ink-soft">
        {label}
      </label>
      <input id={id} name={id} className={input} {...props} />
    </div>
  );
}

function freshMessage(t: ClientDictionary["account"]["security"], status?: number, fallback = t.didNotWork) {
  if (status === 429) return t.tooMany;
  if (status === 403) return t.signInAgain;
  return fallback;
}

export function ChangePasswordForm() {
  const t = useT().account.security;
  const [msg, setMsg] = useState<{ tone: "danger" | "success"; text: string } | null>(null);
  const [pending, setPending] = useState(false);
  return (
    <form
      className="space-y-4"
      onSubmit={async (e) => {
        e.preventDefault();
        const form = e.currentTarget;
        const fd = new FormData(form);
        const next = String(fd.get("newPassword"));
        if (next.length < 12) return setMsg({ tone: "danger", text: t.shortPassword });
        if (next !== fd.get("confirm")) return setMsg({ tone: "danger", text: t.mismatch });
        setPending(true);
        const { error } = await authClient.changePassword({ currentPassword: String(fd.get("currentPassword")), newPassword: next, revokeOtherSessions: true });
        setPending(false);
        if (error) return setMsg({ tone: "danger", text: freshMessage(t, error.status, t.wrongCurrent) });
        form.reset();
        setMsg({ tone: "success", text: t.changed });
      }}
    >
      {msg && <Alert tone={msg.tone}>{msg.text}</Alert>}
      <Field id="currentPassword" label={t.currentPassword} type="password" autoComplete="current-password" required />
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="newPassword" label={t.newPassword} type="password" autoComplete="new-password" minLength={12} required />
        <Field id="confirm" label={t.repeatPassword} type="password" autoComplete="new-password" minLength={12} required />
      </div>
      <p className="text-xs text-muted">{t.passwordRule}</p>
      <button type="submit" disabled={pending} className={buttonClass("primary")}>
        {pending ? t.saving : t.change}
      </button>
    </form>
  );
}

/** Saves the backup codes as a text file, made in the browser (nothing is sent to the server). */
function downloadBackupCodes(codes: string[]) {
  const text = `Executive Suite backup codes\nCreated ${new Date().toLocaleString("en-IN")}\nEach code works once. Keep this file somewhere safe, not on your phone.\n\n${codes.join("\n")}\n`;
  const url = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = "executive-suite-backup-codes.txt";
  a.click();
  URL.revokeObjectURL(url);
}

/**
 * Turn two-step verification on (QR code for Google Authenticator, Microsoft Authenticator…) or off.
 * `required`: the organisation requires it for this user, so it cannot be turned off here.
 * `doneHref`: where to go after setup (default: reload this page).
 */
export function TwoFactorSettings({ enabled, required = false, doneHref }: { enabled: boolean; required?: boolean; doneHref?: string }) {
  const t = useT().account.security;
  const [step, setStep] = useState<"idle" | "scan" | "done">("idle");
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [copied, setCopied] = useState(false);

  if (enabled && step !== "done" && required) {
    return (
      <Alert tone="success">
        {t.requiredOn}
      </Alert>
    );
  }

  if (enabled && step !== "done") {
    return (
      <div className="space-y-3">
        <Alert tone="success">{t.isOn}</Alert>
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={async (e) => {
            e.preventDefault();
            if (!window.confirm(t.confirmOff)) return;
            setPending(true);
            const fd = new FormData(e.currentTarget);
            const { error } = await authClient.twoFactor.disable({ password: String(fd.get("pw")) });
            setPending(false);
            if (error) return setError(freshMessage(t, error.status, t.wrongPassword));
            window.location.reload();
          }}
        >
          <div className="flex-1">
            <Field id="pw" label={t.passwordToOff} type="password" autoComplete="current-password" required />
          </div>
          <button type="submit" disabled={pending} className={buttonClass("danger")}>
            {t.turnOff}
          </button>
        </form>
        {error && <Alert tone="danger">{error}</Alert>}
      </div>
    );
  }

  if (step === "done") {
    return (
      <div className="space-y-3">
        <Alert tone="success" title={t.isOnTitle}>
          {t.saveCodes}
        </Alert>
        <ul className="grid grid-cols-2 gap-2 rounded-lg border border-line bg-canvas p-3 font-mono text-sm sm:grid-cols-3">
          {backupCodes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
        <div className="flex flex-wrap gap-2">
          <button type="button" className={buttonClass("secondary")} onClick={() => downloadBackupCodes(backupCodes)}>
            {t.download}
          </button>
          <button
            type="button"
            className={buttonClass("secondary")}
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(backupCodes.join("\n"));
                setCopied(true);
              } catch {
                setCopied(false);
              }
            }}
          >
            {copied ? t.copied : t.copy}
          </button>
          <button type="button" className={buttonClass("primary")} onClick={() => (doneHref ? window.location.assign(doneHref) : window.location.reload())}>
            {t.saved}
          </button>
        </div>
      </div>
    );
  }

  if (step === "scan") {
    return (
      <form
        className="space-y-4"
        onSubmit={async (e) => {
          e.preventDefault();
          setPending(true);
          setError(null);
          const code = String(new FormData(e.currentTarget).get("code") ?? "").replace(/\s/g, "");
          const { error } = await authClient.twoFactor.verifyTotp({ code });
          setPending(false);
          if (error) return setError(t.badCode);
          setStep("done");
        }}
      >
        <p className="text-sm">{t.step1}</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- local data: URL, nothing to optimise */}
        {qr && <img src={qr} alt={t.qrAlt} width={200} height={200} className="rounded-lg border border-line" />}
        {secret && (
          <p className="text-xs text-muted">
            {t.cannotScan} <span className="break-all font-mono text-ink">{secret}</span>
          </p>
        )}
        <p className="text-sm">{t.step2}</p>
        {error && <Alert tone="danger">{error}</Alert>}
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <div className="sm:w-48">
            <Field id="code" label={t.codeLabel} inputMode="numeric" autoComplete="one-time-code" maxLength={6} required />
          </div>
          <button type="submit" disabled={pending} className={buttonClass("primary")}>
            {pending ? t.checking : t.turnOn}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setPending(true);
        setError(null);
        const { data, error } = await authClient.twoFactor.enable({ password: String(new FormData(e.currentTarget).get("pw")) });
        setPending(false);
        if (error || !data) return setError(freshMessage(t, error?.status, t.wrongPassword));
        const uri = (data as { totpURI: string }).totpURI;
        setBackupCodes((data as { backupCodes: string[] }).backupCodes ?? []);
        setSecret(new URL(uri).searchParams.get("secret"));
        setQr(await QRCode.toDataURL(uri, { margin: 1, width: 200 })); // drawn locally: the secret never leaves the browser
        setStep("scan");
      }}
    >
      {!required && <Alert tone="warning">{t.offWarning}</Alert>}
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
        <div className="flex-1">
          <Field id="pw" label={t.confirmPassword} type="password" autoComplete="current-password" required />
        </div>
        <button type="submit" disabled={pending} className={buttonClass("primary")}>
          {pending ? t.starting : t.setUp}
        </button>
      </div>
    </form>
  );
}

/** Signs this user out everywhere except this browser (Better Auth revokes the other sessions). */
export function SignOutOtherDevices({ others }: { others: number }) {
  const t = useT().account.security;
  const [state, setState] = useState<"idle" | "done" | "error">("idle");
  const [pending, setPending] = useState(false);
  if (others === 0) return <p className="text-sm text-muted">{t.noOthers}</p>;
  return (
    <div className="space-y-2">
      {state === "done" && <Alert tone="success">{t.othersSignedOut}</Alert>}
      {state === "error" && <Alert tone="danger">{t.othersFailed}</Alert>}
      <button
        type="button"
        disabled={pending || state === "done"}
        className={buttonClass("secondary")}
        onClick={async () => {
          setPending(true);
          const { error } = await authClient.revokeOtherSessions();
          setPending(false);
          setState(error ? "error" : "done");
          if (!error) window.location.reload();
        }}
      >
        {t.signOutOthers}
      </button>
    </div>
  );
}
