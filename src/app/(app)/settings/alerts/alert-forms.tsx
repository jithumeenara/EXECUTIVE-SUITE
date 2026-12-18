"use client";

import { useEffect, useState } from "react";
import { BellRing } from "lucide-react";
import { ActionForm, QuickActionForm, SubmitButton, TextField } from "@/components/form";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { buttonClass } from "@/components/ui";
import { useOneAtATime } from "@/components/use-one-at-a-time";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";
import { pushPublicKey, removePushBrowser, saveAlertChoices, savePushBrowser, sendTestAlert } from "./actions";

const box = "size-5 shrink-0 accent-fill";

export function AlertChoicesForm({ quiet, from, until, telegram, push, linked }: { quiet: boolean; from: string; until: string; telegram: boolean; push: boolean; linked: boolean }) {
  const t = useT().account.alerts;
  const [on, setOn] = useState(quiet);
  return (
    <ActionForm action={saveAlertChoices} className="space-y-5">
      <fieldset className="space-y-3">
        <legend className="text-sm font-semibold">{t.quietTitle}</legend>
        <p className="text-sm leading-relaxed text-muted">{t.quietDesc}</p>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input type="checkbox" name="quiet" checked={on} onChange={(e) => setOn(e.target.checked)} className={box} /> {t.quietOn}
        </label>
        {on && (
          <div className="grid grid-cols-2 gap-4 sm:max-w-sm">
            <TextField label={t.from} name="from" type="time" defaultValue={from || "22:00"} required />
            <TextField label={t.until} name="until" type="time" defaultValue={until || "06:00"} required />
          </div>
        )}
      </fieldset>
      <fieldset className="space-y-2">
        <legend className="text-sm font-semibold">{t.channelsTitle}</legend>
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input type="checkbox" name="telegram" defaultChecked={telegram} className={box} /> {t.telegramOn}
        </label>
        {!linked && <p className="text-sm text-muted">{t.telegramNot}</p>}
        <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
          <input type="checkbox" name="push" defaultChecked={push} className={box} /> {t.pushOn}
        </label>
        <p className="text-sm text-muted">{t.offNote}</p>
      </fieldset>
      <SubmitButton>{t.save}</SubmitButton>
    </ActionForm>
  );
}

type Can = "checking" | "no" | "iphone" | "blocked" | "ok";

/** The browser's own key, as the server stores it. */
const toKey = (b64: string) => {
  const raw = atob(b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "="));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/**
 * Turn alerts on for this browser. Permission is asked only after the tap. On iPhone this works only
 * from the Home Screen app (iOS 16.4+), so the steps are shown instead of a button that cannot work.
 */
export function PushSetup({ browsers }: { browsers: { id: string; label: string; last: string | null }[] }) {
  const t = useT().account.alerts;
  const [can, setCan] = useState<Can>("checking");
  const [mine, setMine] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, run] = useOneAtATime();

  useEffect(() => {
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    const standalone = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
    const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
    const next: Can = ios && !standalone ? "iphone" : !supported ? "no" : Notification.permission === "denied" ? "blocked" : "ok";
    // What this browser can do is known only here, after the page has loaded.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCan(next);
    if (next === "ok")
      navigator.serviceWorker
        .getRegistration("/")
        .then((r) => r?.pushManager.getSubscription())
        .then((s) => setMine(s?.endpoint ?? null))
        .catch(() => undefined);
  }, []);

  function turnOn() {
    setError(null);
    run(async () => {
      try {
        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          setCan(permission === "denied" ? "blocked" : "ok");
          if (permission !== "denied") setError(t.failed);
          return;
        }
        const key = await pushPublicKey();
        if (!key) return setError(t.failed);
        await navigator.serviceWorker.register("/sw.js", { scope: "/" });
        const reg = await navigator.serviceWorker.ready;
        const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(key) }));
        const r = await savePushBrowser(sub.toJSON());
        if (!r.ok) return setError(r.error ?? t.failed);
        setMine(sub.endpoint);
      } catch {
        setError(t.failed);
      }
    });
  }

  function turnOff() {
    run(async () => {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = await reg?.pushManager.getSubscription();
      if (sub) {
        const form = new FormData();
        form.set("endpoint", sub.endpoint);
        await removePushBrowser({}, form);
        await sub.unsubscribe().catch(() => undefined);
      }
      setMine(null);
    });
  }

  return (
    <div className="space-y-4">
      {can === "iphone" && <p className="rounded-lg bg-canvas p-3 text-sm leading-relaxed">{t.iphone}</p>}
      {can === "no" && <p className="text-sm text-muted">{t.notSupported}</p>}
      {can === "blocked" && <p role="alert" className="text-sm font-medium text-brand-700">{t.blocked}</p>}
      {can === "ok" && (
        <div className="flex flex-wrap items-center gap-2">
          {mine ? (
            <button type="button" onClick={turnOff} disabled={busy} className={buttonClass("secondary", "md")}>
              {t.turnOff}
            </button>
          ) : (
            <button type="button" onClick={turnOn} disabled={busy} aria-busy={busy} className={buttonClass("primary", "md")}>
              <BellRing className="size-4" aria-hidden="true" /> {busy ? t.turningOn : t.turnOn}
            </button>
          )}
          {browsers.length > 0 && (
            <QuickActionForm action={sendTestAlert}>
              <SubmitButton variant="secondary">{t.test}</SubmitButton>
            </QuickActionForm>
          )}
        </div>
      )}
      {error && <p role="alert" className="text-sm font-medium text-brand-700">{error}</p>}
      {browsers.length === 0 ? (
        <p className="text-sm text-muted">{t.noBrowsers}</p>
      ) : (
        <ul className="divide-y divide-line rounded-lg border border-line">
          {browsers.map((b) => (
            <li key={b.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="min-w-0">
                <span className="font-medium">{b.label}</span>
                {b.last && <span className="text-muted"> · {fmt(t.lastSent, { when: b.last })}</span>}
              </span>
              <QuickActionForm action={removePushBrowser}>
                <input type="hidden" name="id" value={b.id} />
                <ConfirmSubmit message={fmt(t.removeAsk, { name: b.label })} variant="secondary">
                  {t.remove}
                </ConfirmSubmit>
              </QuickActionForm>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
