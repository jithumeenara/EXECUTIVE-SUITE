"use client";

import { useState } from "react";
import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { DeleteAsk } from "../people/delete-ask";
import { labelLogin, newPassword, removeLogin, renameLogin, switchLogin, untilLogin } from "./actions";

const LABELS = ["pa", "executive", "none"] as const;

/** The fields of a new login, inside a person's form. */
export function LoginFields({ today, executiveTaken, member = false }: { today: string; executiveTaken: boolean; /** The member's own login: nothing to choose, and it does not end. */ member?: boolean }) {
  const w = useT().logins;
  const [temporary, setTemporary] = useState(false);
  return (
    <div className="fs-cat">
      <h3>{w.one}</h3>
      <Field label={w.username} htmlFor="username" hint={w.usernameHint}>
        <TextInput name="username" maxLength={30} autoComplete="off" autoCapitalize="none" spellCheck={false} required hint />
      </Field>
      <Field label={w.password} htmlFor="password" hint={w.passwordHint}>
        <TextInput name="password" type="password" minLength={10} maxLength={128} autoComplete="new-password" required hint />
      </Field>
      {member ? (
        <>
          <input type="hidden" name="login" value="1" />
          <input type="hidden" name="label" value="executive" />
        </>
      ) : (
        <>
      <Field label={w.label} htmlFor="label" hint={w.labelNote}>
        <select id="label" name="label" defaultValue="pa" aria-describedby="label-hint">
          {LABELS.filter((k) => k !== "executive" || !executiveTaken).map((k) => (
            <option key={k} value={k}>
              {w.labels[k]}
            </option>
          ))}
        </select>
      </Field>
      <label className="fs-check">
        <input type="checkbox" checked={temporary} onChange={(e) => setTemporary(e.target.checked)} />
        <span>
          {w.temporary}
          <small>{w.temporaryHint}</small>
        </span>
      </label>
      {temporary ? (
        <Field label={w.until} htmlFor="loginUntil">
          <TextInput name="loginUntil" type="date" min={today} required />
        </Field>
      ) : null}
        </>
      )}
    </div>
  );
}

/** The last day of a login that is there already; empty = it does not end. */
export function UntilForm({ id, until, today }: { id: string; until: string; today: string }) {
  const t = useT();
  return (
    <ActionForm action={untilLogin} submit={t.people.save} working={t.member.saving} className="form-card">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="was" value={until} />
      <Field label={t.logins.until} htmlFor="loginUntil" hint={t.logins.untilHint}>
        <TextInput key={until} name="loginUntil" type="date" min={today} defaultValue={until} hint />
      </Field>
    </ActionForm>
  );
}

/** `back`: a login without a person has a page of its own, which goes away with it. */
export function DeleteLogin({ id, name, back }: { id: string; name: string; back?: boolean }) {
  const t = useT();
  return (
    <DeleteAsk open={t.logins.deleteTitle} title={fmt(t.logins.deleteAsk, { name })} hint={t.logins.deleteHint}>
      {(close) => (
        <ActionForm action={removeLogin} submit={t.people.deleteYes} working={t.people.deleting} className="delete-form" secondary={close}>
          <input type="hidden" name="id" value={id} />
          {back ? <input type="hidden" name="back" value="1" /> : null}
        </ActionForm>
      )}
    </DeleteAsk>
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
