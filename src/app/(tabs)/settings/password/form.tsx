"use client";

import { ActionForm, Field, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { changeOwnPassword } from "./actions";

export function OwnPasswordForm() {
  const t = useT();
  const w = t.password;
  return (
    <ActionForm action={changeOwnPassword} submit={w.save} working={w.saving} className="form-card">
      <Field label={w.current} htmlFor="current">
        <TextInput name="current" type="password" autoComplete="current-password" maxLength={128} required />
      </Field>
      <Field label={w.next} htmlFor="password" hint={t.logins.passwordHint.split(".")[0] + "."}>
        <TextInput name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required hint />
      </Field>
      <Field label={w.again} htmlFor="again">
        <TextInput name="again" type="password" autoComplete="new-password" minLength={10} maxLength={128} required />
      </Field>
    </ActionForm>
  );
}
