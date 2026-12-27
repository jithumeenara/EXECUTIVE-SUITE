"use client";

import { createContext, startTransition, useActionState, useContext, useRef, useState, type FormEvent, type ReactNode } from "react";
import { IconTile } from "@/components/ui/icons";
import { Popup } from "@/components/ui/popup";
import type { ActionResult, ActionState } from "@/lib/action-result";
import { useT } from "@/i18n/client";

// Forms post to a Server Action and show its answer in the person's language. The button locks
// on the first tap and shows that it is working until the server answers; the server also counts a
// repeated request once. "Saved" is shown only after the server confirms.

type Action = (state: ActionState, form: FormData) => Promise<ActionResult>;

const Invalid = createContext<readonly string[]>([]);
/** Fields the server marked (aria-invalid). */
export const useInvalid = (name: string) => useContext(Invalid).includes(name);

export function Answer({ state, names }: { state: ActionState; names?: Record<string, string> }) {
  const t = useT();
  if (!state?.say) return <p className="form-answer" aria-live="polite" />;
  // Several fields left empty: their names are listed.
  const missing = !state.ok && names && state.fields && state.fields.length > 1 ? state.fields.flatMap((f) => names[f] ?? []) : undefined;
  const lines = !state.ok ? (state.lines ?? missing) : undefined;
  return (
    <div className={`form-answer ${state.ok ? "is-ok" : "is-error"}`} role={state.ok ? "status" : "alert"}>
      <p>{t.refusals[state.say]}</p>
      {lines?.length ? (
        <ul className="form-lines">
          {lines.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/**
 * A form with fields, one main button and the answer under it. With `keep`, the fields keep what
 * was typed after a refusal (the form is sent by script, not reset). With `anyway`, a refusal (a
 * clash with the day, something left empty) comes as a message over the page: OK closes it and goes
 * to the first field marked. When the server asks (`confirm`), the message has a second button that
 * posts the same form again with anyway=1.
 */
export function ActionForm({
  action,
  submit,
  working,
  children,
  className,
  secondary,
  keep = false,
  anyway,
  names,
}: {
  action: Action;
  submit: string;
  working: string;
  children: ReactNode;
  className?: string;
  secondary?: ReactNode;
  keep?: boolean;
  anyway?: string;
  /** The fields' names, for the message that lists what is left empty. */
  names?: Record<string, string>;
}) {
  const t = useT();
  const form = useRef<HTMLFormElement>(null);
  const [seen, setSeen] = useState<ActionState>(null);
  const [state, run, pending] = useActionState(action, null);
  const onSubmit = keep
    ? (e: FormEvent<HTMLFormElement>) => {
        e.preventDefault();
        if (pending) return;
        const sub = (e.nativeEvent as SubmitEvent).submitter;
        const data = new FormData(e.currentTarget, sub instanceof HTMLElement ? sub : null);
        startTransition(() => run(data));
      }
    : undefined;
  const refused = anyway && state && !state.ok ? state : null;
  const close = () => {
    setSeen(state);
    // After the message has gone and given the focus back.
    requestAnimationFrame(() => form.current?.querySelector<HTMLElement>("input[aria-invalid=true]:not([type=hidden]), textarea[aria-invalid=true], fieldset[aria-invalid=true] input")?.focus());
  };
  return (
    <form ref={form} action={keep ? undefined : run} onSubmit={onSubmit} className={`form ${className ?? ""}`} aria-busy={pending || undefined} noValidate encType={keep ? "multipart/form-data" : undefined}>
      <Invalid value={state && !state.ok ? (state.fields ?? []) : []}>{children}</Invalid>
      {anyway ? (
        <Popup open={!!refused && seen !== state} onClose={close} label={refused ? t.refusals[refused.say] : ""}>
          <IconTile name="warn" tone={refused?.confirm ? "yellow" : "red"} />
          <Answer state={state} names={names} />
          {refused?.enough ? <p className="popup-turn">{refused.enough.say}</p> : null}
          {refused?.agreed ? <input type="hidden" name="agreed" value={refused.agreed} /> : null}
          <div className="popup-btns">
            {refused?.enough ? (
              <button type="submit" name="agreed" value={refused.enough.value} className="btn-big btn-pri" disabled={pending}>
                {pending ? working : refused.enough.yes}
              </button>
            ) : null}
            <button type="button" className={`btn-big ${refused?.enough ? "btn-sec" : "btn-pri"}`} disabled={pending} onClick={close}>
              {t.common.ok}
            </button>
            {refused?.confirm ? (
              <button type="submit" name="anyway" value="1" className="btn-big btn-sec" disabled={pending}>
                {pending ? working : anyway}
              </button>
            ) : null}
          </div>
        </Popup>
      ) : null}
      {refused ? null : <Answer state={state} names={names} />}
      <button type="submit" className="btn-big btn-pri" disabled={pending}>
        {pending ? working : submit}
      </button>
      {secondary}
    </form>
  );
}

/** One button with hidden values (a switch, "switch off"): it locks while the server answers. */
export function QuickForm({
  action,
  values,
  children,
  className,
  pressed,
  label,
  showAnswer = true,
}: {
  action: Action;
  values: Record<string, string>;
  children: ReactNode;
  className?: string;
  pressed?: boolean;
  label?: string;
  showAnswer?: boolean;
}) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form action={run} className="quick-form">
      {Object.entries(values).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button type="submit" className={className} aria-pressed={pressed} aria-label={label} disabled={pending} aria-busy={pending || undefined}>
        {children}
      </button>
      {showAnswer && state && !state.ok ? <Answer state={state} /> : null}
    </form>
  );
}

/** A button that takes something away or ends it: a popup asks first, and only OK sends. A refusal is shown there. */
export function AskForm({ action, values, children, className, label, ask, about }: { action: Action; values: Record<string, string>; children: ReactNode; className?: string; label?: string; ask: string; about?: string }) {
  const t = useT();
  const [state, run, pending] = useActionState(action, null);
  // The answer there was when it was asked: a new one that is fine ends the question.
  const [asked, setAsked] = useState<{ was: ActionState } | null>(null);
  const answer = asked && asked.was !== state ? state : null;
  const open = asked !== null && !answer?.ok;
  return (
    <>
      <button type="button" className={className} aria-label={label} title={label} aria-haspopup="dialog" onClick={() => setAsked({ was: state })}>
        {children}
      </button>
      <Popup open={open} onClose={() => setAsked(null)} label={ask}>
        <IconTile name="warn" tone="red" />
        <h2 className="popup-ask">{ask}</h2>
        {about ? <p className="note">{about}</p> : null}
        <form action={run} className="popup-btns" aria-busy={pending || undefined}>
          {Object.entries(values).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          {answer && !answer.ok ? <Answer state={answer} /> : null}
          <button type="submit" className="btn-big btn-pri" disabled={pending}>
            {pending ? t.ask.working : t.common.ok}
          </button>
          <button type="button" className="btn-big btn-sec" data-first onClick={() => setAsked(null)}>
            {t.ask.cancel}
          </button>
        </form>
      </Popup>
    </>
  );
}

/** A labelled field; the input inside reads `useInvalid`. */
export function Field({ label, hint, htmlFor, children }: { label: string; hint?: string; htmlFor: string; children: ReactNode }) {
  return (
    <div className="field">
      <label htmlFor={htmlFor}>{label}</label>
      {children}
      {hint ? (
        <small className="field-hint" id={`${htmlFor}-hint`}>
          {hint}
        </small>
      ) : null}
    </div>
  );
}

export function TextInput({ name, hint, ...rest }: React.InputHTMLAttributes<HTMLInputElement> & { name: string; hint?: boolean }) {
  const bad = useInvalid(name);
  return <input id={name} name={name} className="input" aria-invalid={bad || undefined} aria-describedby={hint ? `${name}-hint` : undefined} {...rest} />;
}
