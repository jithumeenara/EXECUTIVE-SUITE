"use client";

import { createContext, startTransition, useActionState, useContext, type FormEvent, type ReactNode } from "react";
import type { ActionResult, ActionState } from "@/lib/action-result";
import { useT } from "@/i18n/client";

// Forms post to a Server Action and show its answer in the person's language. The button locks
// on the first tap and shows that it is working until the server answers; the server also counts a
// repeated request once. "Saved" is shown only after the server confirms.

type Action = (state: ActionState, form: FormData) => Promise<ActionResult>;

const Invalid = createContext<readonly string[]>([]);
/** Fields the server marked (aria-invalid). */
export const useInvalid = (name: string) => useContext(Invalid).includes(name);

export function Answer({ state }: { state: ActionState }) {
  const t = useT();
  if (!state?.say) return <p className="form-answer" aria-live="polite" />;
  const lines = !state.ok ? state.lines : undefined;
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
 * was typed after a refusal (the form is sent by script, not reset). When the server asks
 * (`confirm`), a second button posts the same form again with anyway=1.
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
}: {
  action: Action;
  submit: string;
  working: string;
  children: ReactNode;
  className?: string;
  secondary?: ReactNode;
  keep?: boolean;
  anyway?: string;
}) {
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
  const ask = !!anyway && !!state && !state.ok && state.confirm;
  return (
    <form action={keep ? undefined : run} onSubmit={onSubmit} className={`form ${className ?? ""}`} aria-busy={pending || undefined} noValidate encType={keep ? "multipart/form-data" : undefined}>
      <Invalid value={state && !state.ok ? (state.fields ?? []) : []}>{children}</Invalid>
      <Answer state={state} />
      {ask ? (
        <button type="submit" name="anyway" value="1" className="btn-big btn-sec" disabled={pending}>
          {pending ? working : anyway}
        </button>
      ) : null}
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
