"use client";

import { useRouter } from "next/navigation";
import { useActionState, useEffect, useState, useSyncExternalStore } from "react";
import { ActionForm, Field, AskForm, TextInput } from "@/components/form";
import { TimeField } from "@/components/time-field";
import { useT } from "@/i18n/client";
import type { ActionResult } from "@/lib/action-result";
import { CLEAR_AFTER, type ClearAfter } from "@/lib/chat-clear";
import { addBrowser, endLink, pushKey, removeBrowser, saveClear, saveQuiet, startLink, testTelegram } from "./actions";

/** Password, then the address (and its picture for another phone). The code is shown once. */
export function LinkForm() {
  const t = useT();
  const w = t.myAlerts;
  const [state, run, pending] = useActionState(startLink, null);
  const router = useRouter();
  const waiting = !!state?.url;
  const [over, setOver] = useState(false);
  // While the link is open: asked every 3 seconds whether Start was pressed, and at once when the
  // person comes back from Telegram. The page itself then shows "Connected".
  useEffect(() => {
    if (!waiting) return;
    const look = () => document.visibilityState === "visible" && router.refresh();
    const every = setInterval(look, 3_000);
    const end = setTimeout(() => {
      clearInterval(every);
      setOver(true);
    }, 10 * 60_000);
    document.addEventListener("visibilitychange", look);
    return () => {
      clearInterval(every);
      clearTimeout(end);
      document.removeEventListener("visibilitychange", look);
    };
  }, [waiting, router]);
  if (state?.url)
    return (
      <div className="tg-link" role="status">
        <p>{w.linkReady}</p>
        <p className={over ? "sys-stop" : "tg-wait"}>{over ? w.linkOver : w.waiting}</p>
        {over ? (
          <button type="button" className="btn-big btn-sec" onClick={() => location.reload()}>
            {w.again}
          </button>
        ) : null}
        <a className="btn-big btn-pri" href={state.url} target="_blank" rel="noopener noreferrer">
          {w.openTelegram}
        </a>
        <p>{w.orScan}</p>
        {/* A picture made on the server for this one code. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={state.qr} width={220} height={220} alt={w.qr} />
      </div>
    );
  const bad = !!state && !state.result.ok;
  return (
    <form action={run} className="form form-card" aria-busy={pending || undefined} noValidate>
      <Field label={w.password} htmlFor="password" hint={w.passwordHint}>
        <TextInput name="password" type="password" autoComplete="current-password" maxLength={128} aria-invalid={bad || undefined} required hint />
      </Field>
      {bad && state.result.say ? (
        <div className="form-answer is-error" role="alert">
          <p>{t.refusals[state.result.say]}</p>
        </div>
      ) : (
        <p className="form-answer" aria-live="polite" />
      )}
      <button type="submit" className="btn-big btn-pri" disabled={pending}>
        {pending ? w.working : w.link}
      </button>
    </form>
  );
}

export function LinkedButtons() {
  const t = useT();
  const w = t.myAlerts;
  return (
    <>
      <ActionForm action={testTelegram} className="tg-test" submit={w.test} working={w.working}>
        {null}
      </ActionForm>
      <AskForm action={endLink} ask={t.ask.end} about={w.end} values={{}} className="prog-delete press">
        {w.end}
      </AskForm>
    </>
  );
}

/** When this chat is cleared; `personId`: of somebody without a login, on their page. */
export function ClearForm({ after, personId }: { after: ClearAfter; personId?: string }) {
  const w = useT().myAlerts;
  return (
    <ActionForm action={saveClear} submit={w.save} working={w.working} className="form-card" keep>
      <input type="hidden" name="was" value={after} />
      {personId ? <input type="hidden" name="personId" value={personId} /> : null}
      <Field label={w.clear} htmlFor="after" hint={w.clearNote}>
        <select id="after" name="after" defaultValue={after} aria-describedby="after-hint">
          {CLEAR_AFTER.map((x) => (
            <option key={x} value={x}>
              {w.clearAfter[x]}
            </option>
          ))}
        </select>
      </Field>
    </ActionForm>
  );
}

export function QuietForm({ from, until }: { from: string; until: string }) {
  const t = useT();
  const w = t.myAlerts;
  return (
    <ActionForm action={saveQuiet} submit={w.save} working={w.working} className="form-card" keep>
      <div className="two">
        <Field label={w.from} htmlFor="from">
          <TimeField name="from" value={from} />
        </Field>
        <Field label={w.until} htmlFor="until">
          <TimeField name="until" value={until} />
        </Field>
      </div>
    </ActionForm>
  );
}

const never = () => () => {};
const canPush = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const bytes = (key: string) => Uint8Array.from(atob(key.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));

/** Turns on alerts in this browser: the phone asks for permission after the tap. */
export function PushButton() {
  const t = useT();
  const w = t.myAlerts;
  const able = useSyncExternalStore(never, canPush, () => true);
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<ActionResult | null>(null);
  if (!able) return <p className="field-hint">{w.pushNot}</p>;
  const turnOn = async () => {
    setBusy(true);
    setAnswer(null);
    try {
      if ((await Notification.requestPermission()) !== "granted") return setAnswer({ ok: false, say: "pushBlocked" });
      const key = await pushKey();
      if (!key) return setAnswer({ ok: false, say: "failed" });
      await navigator.serviceWorker.register("/sw.js");
      const reg = await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
      const j = sub.toJSON();
      setAnswer(await addBrowser({ endpoint: sub.endpoint, p256dh: j.keys?.p256dh ?? "", auth: j.keys?.auth ?? "" }));
    } catch {
      setAnswer({ ok: false, say: "pushFailed" });
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="form">
      <div className={`form-answer ${answer ? (answer.ok ? "is-ok" : "is-error") : ""}`} role={answer && !answer.ok ? "alert" : "status"}>
        {answer?.say ? <p>{t.refusals[answer.say]}</p> : null}
      </div>
      <button type="button" className="btn-big btn-pri" onClick={turnOn} disabled={busy} aria-busy={busy || undefined}>
        {busy ? w.working : w.pushOn}
      </button>
    </div>
  );
}

export function RemoveBrowser({ id, label }: { id: string; label: string }) {
  const t = useT();
  const w = t.myAlerts;
  return (
    <AskForm action={removeBrowser} ask={t.ask.remove} about={label} values={{ id }} className="tg-off press" label={`${w.pushOff}: ${label}`}>
      {w.pushOff}
    </AskForm>
  );
}
