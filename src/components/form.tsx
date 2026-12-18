"use client";

import { createContext, startTransition, use, useActionState, useEffect, useEffectEvent, useId, useRef, type ComponentProps, type FormEvent, type ReactNode, type RefObject } from "react";
import { useFormStatus } from "react-dom";
import { LoaderCircle } from "lucide-react";
import { Alert, buttonClass, cn } from "@/components/ui";
import type { FormState } from "@/lib/forms";
import { useEnglishRefusals, useT } from "@/i18n/client";
import { sayRefusal } from "@/lib/refusal-words";

/** A refusal from the server in the page's language (src/lib/refusal-words.ts). */
export function useSay() {
  const t = useT();
  const english = useEnglishRefusals();
  return (message: string) => sayRefusal(message, english, t.refusals);
}

type Action = (state: FormState, formData: FormData) => Promise<FormState>;

const FormCtx = createContext<{ state: FormState; pending: boolean }>({ state: {}, pending: false });

/**
 * The first tap counts: while a form is being sent everything in it is disabled and its button shows
 * a spinner (`.sending` in globals.css). `sent` also stops a second tap in the same moment, before
 * React has disabled the button.
 */
function Lock({ sentRef, children }: { sentRef: RefObject<boolean>; children: ReactNode }) {
  const { pending } = useFormStatus();
  useEffect(() => {
    if (!pending) sentRef.current = false;
  }, [pending, sentRef]);
  return (
    <fieldset disabled={pending} className={cn("contents", pending && "sending")}>
      {children}
    </fieldset>
  );
}

function firstTapOnly(e: FormEvent, sent: RefObject<boolean>) {
  if (sent.current) e.preventDefault();
  else sent.current = true;
}

/** A plain form for a Server Action without an answer (mark as read, delete, pickup steps), locked while it is sent. */
export function LockForm({ action, children, className }: { action: (formData: FormData) => void | Promise<void>; children: ReactNode; className?: string }) {
  const sent = useRef(false);
  return (
    <form action={action} onSubmit={(e) => firstTapOnly(e, sent)} className={className}>
      <Lock sentRef={sent}>{children}</Lock>
    </form>
  );
}

/**
 * Form wired to a Server Action with useActionState.
 * Submitting through startTransition keeps typed values when the server returns errors
 * (a plain form action would reset the fields). Without JavaScript the native action still works.
 */
export function ActionForm({
  action,
  children,
  className,
  id,
  resetOnSuccess,
  closeOnSuccess,
  onSuccess,
}: {
  action: Action;
  children: ReactNode;
  className?: string;
  id?: string;
  /** Clear the fields after a successful save (used for secrets such as API keys). */
  resetOnSuccess?: boolean;
  /** Inside a popup: close it (and clear an "add" form) after a successful save. */
  closeOnSuccess?: boolean;
  /** Called once after each successful save. */
  onSuccess?: () => void;
}) {
  const [state, formAction, pending] = useActionState(action, {});
  const say = useSay();
  const formRef = useRef<HTMLFormElement>(null);
  const sent = useRef(false);
  useEffect(() => {
    if (!pending) sent.current = false;
  }, [pending]);
  const saved = useEffectEvent(() => onSuccess?.());
  useEffect(() => {
    if (!state.ok) return;
    if (resetOnSuccess) formRef.current?.reset();
    if (closeOnSuccess) formRef.current?.closest("dialog")?.close();
    saved();
  }, [resetOnSuccess, closeOnSuccess, state]);
  return (
    <FormCtx value={{ state, pending }}>
      <form
        ref={formRef}
        id={id}
        action={formAction}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (sent.current) return;
          sent.current = true;
          const fd = new FormData(e.currentTarget);
          const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
          if (submitter?.name) fd.set(submitter.name, submitter.value);
          startTransition(() => formAction(fd));
        }}
        className={cn("space-y-4", className)}
      >
        {state.error && <Alert tone="danger">{say(state.error)}</Alert>}
        {state.ok && state.message && <Alert tone="success">{say(state.message)}</Alert>}
        {children}
      </form>
    </FormCtx>
  );
}

/**
 * A small one-tap form (status buttons, "+15 min"): a refusal from the server is shown right under
 * the button instead of the error page. Children are the hidden inputs and the button.
 */
export function QuickActionForm({ action, children, className }: { action: Action; children: ReactNode; className?: string }) {
  const [state, formAction, pending] = useActionState(action, {});
  const say = useSay();
  const sent = useRef(false);
  return (
    <form action={formAction} onSubmit={(e) => firstTapOnly(e, sent)} aria-busy={pending} className={className}>
      <Lock sentRef={sent}>{children}</Lock>
      {state.error && (
        <p role="alert" className="mt-1.5 max-w-xs basis-full text-sm font-medium text-brand-700">
          {say(state.error)}
        </p>
      )}
    </form>
  );
}

export function useFormCtx() {
  return use(FormCtx);
}

export function SubmitButton({ children, variant = "primary", className, ...props }: ComponentProps<"button"> & { variant?: "primary" | "secondary" | "danger" }) {
  const { pending } = useFormCtx();
  const t = useT();
  return (
    <button type="submit" disabled={pending} aria-busy={pending} className={buttonClass(variant, "md", className)} {...props}>
      {pending && <LoaderCircle className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />}
      {pending ? t.common.saving : children}
    </button>
  );
}

const fieldInput =
  "block w-full rounded-lg border border-line-strong bg-surface px-3 text-ink placeholder:text-muted/70 focus:border-brand-600 focus:outline-none focus:ring-2 focus:ring-brand-100 aria-[invalid=true]:border-brand-600";

function FieldShell({ label, name, hint, required, children, id, className }: { label: string; name: string; hint?: string; required?: boolean; children: ReactNode; id: string; className?: string }) {
  const { state } = useFormCtx();
  const say = useSay();
  const error = state.fieldErrors?.[name];
  return (
    <div className={cn("space-y-1.5", className)}>
      <label htmlFor={id} className="block text-sm font-semibold text-ink-soft">
        {label}
        {required && <span className="text-brand-600"> *</span>}
      </label>
      {children}
      {error ? (
        <p id={`${id}-error`} className="text-sm font-medium text-brand-700">
          {say(error)}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="text-xs text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

type FieldProps = { label: string; name: string; hint?: string; className?: string };

export function TextField({ label, name, hint, className, required, ...props }: FieldProps & ComponentProps<"input">) {
  const id = useId();
  const { state } = useFormCtx();
  const invalid = Boolean(state.fieldErrors?.[name]);
  return (
    <FieldShell label={label} name={name} hint={hint} required={required} id={id} className={className}>
      <input
        id={id}
        name={name}
        required={required}
        aria-invalid={invalid}
        aria-describedby={invalid ? `${id}-error` : hint ? `${id}-hint` : undefined}
        className={cn(fieldInput, "h-11 pointer-coarse:h-[44px]")}
        {...props}
      />
    </FieldShell>
  );
}

export function TextAreaField({ label, name, hint, className, required, ...props }: FieldProps & ComponentProps<"textarea">) {
  const id = useId();
  const { state } = useFormCtx();
  const invalid = Boolean(state.fieldErrors?.[name]);
  return (
    <FieldShell label={label} name={name} hint={hint} required={required} id={id} className={className}>
      <textarea id={id} name={name} rows={3} aria-invalid={invalid} className={cn(fieldInput, "py-2.5")} {...props} />
    </FieldShell>
  );
}

export function SelectField({
  label,
  name,
  hint,
  className,
  required,
  options,
  placeholder,
  before,
  ...props
}: FieldProps & ComponentProps<"select"> & { options: { value: string; label: string }[]; placeholder?: string; before?: ReactNode }) {
  const id = useId();
  const { state } = useFormCtx();
  const invalid = Boolean(state.fieldErrors?.[name]);
  return (
    <FieldShell label={label} name={name} hint={hint} required={required} id={id} className={className}>
      {before}
      <select id={id} name={name} aria-invalid={invalid} className={cn(fieldInput, "h-11 pr-8 pointer-coarse:h-[44px]")} {...props}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </FieldShell>
  );
}

export function FormActions({ children }: { children: ReactNode }) {
  return <div className="flex flex-col-reverse gap-2 border-t border-line pt-4 sm:flex-row sm:justify-end">{children}</div>;
}
