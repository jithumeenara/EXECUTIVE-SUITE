"use client";

import { ActionForm, Field, AskForm, TextInput } from "@/components/form";
import { CheckedInput } from "@/components/checked-input";
import { useT } from "@/i18n/client";
import { changeOwnMail, endDevice, endOtherDevices, stopTwoStep } from "./actions";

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

/** The Global Admin's own mail ID. */
export function OwnMail({ username }: { username: string }) {
  const t = useT();
  return (
    <ActionForm action={changeOwnMail} submit={t.logins.saveMail} working={t.security.working} className="form-card">
      <input type="hidden" name="was" value={username} />
      <Field label={t.logins.username} htmlFor="username">
        <CheckedInput key={username} check="mail" name="username" type="email" inputMode="email" maxLength={100} autoComplete="username" autoCapitalize="none" spellCheck={false} defaultValue={username.includes("@") ? username : ""} required />
      </Field>
      <Field label={t.security.password} htmlFor="password">
        <TextInput name="password" type="password" autoComplete="current-password" maxLength={128} required />
      </Field>
    </ActionForm>
  );
}
