"use client";

import { startTransition, useActionState, useState, type ReactNode } from "react";
import type { ActionResult, ActionState, AskWhen } from "@/lib/action-result";
import { TimeField } from "@/components/time-field";
import { Popup } from "@/components/ui/popup";
import { useT } from "@/i18n/client";
import { clockWords, fmt } from "@/i18n/format";

type Action = (state: ActionState, form: FormData) => Promise<ActionResult>;

/**
 * "Left" or "Arrived" tapped late (owner, 26 Dec 2026): they may have forgotten to mark it, so a popup asks
 * when it was: on time, now, or another time. Nothing is saved until one is chosen.
 */
export function WhenAsk({ when, action, values, about, onClose }: { when: AskWhen | null; action: Action; values: Record<string, string>; /** One line under the question. */ about?: string; onClose: () => void }) {
  const t = useT();
  const w = t.trip;
  const [state, run, pending] = useActionState(async (was: ActionState, form: FormData) => {
    const r = await action(was, form);
    if (r.ok) startTransition(onClose);
    return r;
  }, null);
  const kept = Object.entries(values).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />);
  const left = when?.step === "left";
  const ask = when?.early ? (left ? t.refusals.earlyLeft : t.refusals.earlyArrived) : left ? t.refusals.whenLeft : t.refusals.whenArrived;
  return (
    <Popup open={when !== null} onClose={onClose} label={ask}>
      <h2 className="popup-ask">{ask}</h2>
      {about ? <p className="note">{about}</p> : null}
      <div className="popup-btns when-ask">
        {state && !state.ok ? (
          <div className="form-answer is-error" role="alert">
            <p>{t.refusals[state.say]}</p>
          </div>
        ) : null}
        {when?.onTime ? (
          <form action={run}>
            {kept}
            <input type="hidden" name="clock" value={when.onTime} />
            <button type="submit" className="btn-big btn-pri" disabled={pending}>
              {fmt(w.whenOnTime, { time: clockWords(when.onTime) })}
            </button>
          </form>
        ) : null}
        <form action={run}>
          {kept}
          <input type="hidden" name="at" value="now" />
          <button type="submit" className="btn-big btn-sec" disabled={pending}>
            {w.whenNow}
          </button>
        </form>
        <form action={run} className="own-time">
          {kept}
          <h3>{w.whenOther}</h3>
          <TimeField name="clock" />
          <button type="submit" className="btn-big btn-sec" disabled={pending}>
            {pending ? w.saving : w.ok}
          </button>
        </form>
        <button type="button" className="btn-big btn-sec" data-first onClick={onClose}>
          {t.ask.cancel}
        </button>
      </div>
    </Popup>
  );
}

/** One tap; asked when it was only when it comes late. */
export function MarkButton({ action, values, className, children }: { action: Action; values: Record<string, string>; className: string; children: ReactNode }) {
  const t = useT();
  const [state, run, pending] = useActionState(action, null);
  const [closed, setClosed] = useState<ActionState>(null);
  const when = state && !state.ok && state.when && state !== closed ? state.when : null;
  return (
    <>
      <form action={run} className="quick-form">
        {Object.entries(values).map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
        <button type="submit" className={className} disabled={pending} aria-busy={pending || undefined}>
          {children}
        </button>
        {state && !state.ok && !state.when ? (
          <div className="form-answer is-error" role="alert">
            <p>{t.refusals[state.say]}</p>
          </div>
        ) : null}
      </form>
      <WhenAsk when={when} action={action} values={values} onClose={() => setClosed(state)} />
    </>
  );
}
