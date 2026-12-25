"use client";

import { useActionState } from "react";
import { ActionForm, Answer, Field, AskForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { confirmTwoStep, endDevice, endOtherDevices, startTwoStep, stopTwoStep } from "./actions";

export function EndDevice({ id, label }: { id: string; label: string }) {
  const t = useT();
  const w = t.security;
  return (
    <AskForm action={endDevice} ask={t.ask.signOut} about={label} values={{ id }} className="tg-off press" label={`${w.signOut}: ${label}`}>
      {w.signOut}
    </AskForm>
  );
}

export function EndOthers() {
  const t = useT();
  const w = t.security;
  return (
    <AskForm action={endOtherDevices} ask={t.ask.signOut} about={w.signOutOthers} values={{}} className="prog-delete press">
      {w.signOutOthers}
    </AskForm>
  );
}

/** Password, then the picture, the spare codes and the first code. The codes are shown once. */
export function TwoStepSetUp() {
  const t = useT();
  const w = t.security;
  const [state, run, pending] = useActionState(startTwoStep, null);
  if (state?.qr)
    return (
      <div className="tg-link">
        <p>{w.scan}</p>
        {/* A picture made on the server for this one login. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={state.qr} width={220} height={220} alt={w.qr} />
        <p>{w.orType}</p>
        <code className="two-step-key">{state.secret}</code>
        <p>{w.spare}</p>
        <ul className="two-step-codes" data-testid="spare-codes">
          {state.codes?.map((c) => (
            <li key={c}>
              <code>{c}</code>
            </li>
          ))}
        </ul>
        <ActionForm action={confirmTwoStep} submit={w.turnOn} working={w.working}>
          <Field label={w.code} htmlFor="code" hint={w.codeHint}>
            <TextInput name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required hint />
          </Field>
        </ActionForm>
      </div>
    );
  const bad = !!state && !state.result.ok;
  return (
    <form action={run} className="form form-card" aria-busy={pending || undefined} noValidate>
      <Field label={w.password} htmlFor="password">
        <TextInput name="password" type="password" autoComplete="current-password" maxLength={128} aria-invalid={bad || undefined} required />
      </Field>
      <Answer state={bad ? state.result : null} />
      <button type="submit" className="btn-big btn-pri" disabled={pending}>
        {pending ? w.working : w.setUp}
      </button>
    </form>
  );
}

export function TwoStepOff() {
  const w = useT().security;
  return (
    <ActionForm action={stopTwoStep} submit={w.turnOff} working={w.working} className="form-card">
      <Field label={w.password} htmlFor="password">
        <TextInput name="password" type="password" autoComplete="current-password" maxLength={128} required />
      </Field>
      <Field label={w.codeOrSpare} htmlFor="code">
        <TextInput name="code" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} maxLength={20} required />
      </Field>
    </ActionForm>
  );
}
