"use client";

import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { addLogin, labelLogin, newPassword, renameLogin, switchLogin } from "./actions";

export function AddLoginForm() {
  const t = useT();
  const w = t.logins;
  return (
    <ActionForm action={addLogin} submit={w.create} working={w.creating} className="form-card">
      <Field label={w.name} htmlFor="name">
        <TextInput name="name" maxLength={120} autoComplete="off" required />
      </Field>
      <Field label={w.username} htmlFor="username" hint={w.usernameHint}>
        <TextInput name="username" maxLength={30} autoComplete="off" autoCapitalize="none" spellCheck={false} required hint />
      </Field>
      <Field label={w.password} htmlFor="password" hint={w.passwordHint}>
        <TextInput name="password" type="password" minLength={10} maxLength={128} autoComplete="new-password" required hint />
      </Field>
    </ActionForm>
  );
}

export function SwitchLogin({ id, active }: { id: string; active: boolean }) {
  const t = useT();
  return (
    <div className="switch-login">
      <QuickForm action={switchLogin} values={{ id, on: active ? "0" : "1" }} className={`btn-big ${active ? "btn-sec" : "btn-pri"}`}>
        {active ? t.logins.switchOff : t.logins.switchOn}
      </QuickForm>
    </div>
  );
}

export function RenameForm({ id, name }: { id: string; name: string }) {
  const t = useT();
  return (
    <ActionForm action={renameLogin} submit={t.logins.saveName} working={t.member.saving} className="form-card">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="was" value={name} />
      <Field label={t.logins.rename} htmlFor="name">
        <TextInput name="name" defaultValue={name} maxLength={120} required />
      </Field>
    </ActionForm>
  );
}

export function PasswordForm({ id }: { id: string }) {
  const t = useT();
  return (
    <ActionForm action={newPassword} submit={t.logins.setPassword} working={t.member.saving} className="form-card">
      <input type="hidden" name="id" value={id} />
      <Field label={t.logins.newPassword} htmlFor="password" hint={t.logins.setPasswordNote}>
        <TextInput name="password" type="password" minLength={10} maxLength={128} autoComplete="new-password" required hint />
      </Field>
    </ActionForm>
  );
}

/** Which alerts this login gets. */
export function LabelPicker({ id, label }: { id: string; label: string }) {
  const w = useT().logins;
  return (
    <div className="pick-grid">
      {(["executive", "pa", "none"] as const).map((k) => (
        <QuickForm key={k} action={labelLogin} values={{ id, label: k, was: label }} className="pick" pressed={k === label}>
          {w.labels[k]}
        </QuickForm>
      ))}
    </div>
  );
}
