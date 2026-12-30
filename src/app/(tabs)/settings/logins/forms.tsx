"use client";

import { useState } from "react";
import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { DeleteAsk } from "../people/delete-ask";
import { submitMemberLogin } from "../member/actions";
import { labelLogin, newPassword, removeLogin, renameLogin, rightsLogin, switchLogin, untilLogin } from "./actions";

/** User name and password of a new login. */
function NewKey() {
  const w = useT().logins;
  return (
    <>
      <Field label={w.username} htmlFor="username" hint={w.usernameHint}>
        <TextInput name="username" maxLength={30} autoComplete="off" autoCapitalize="none" spellCheck={false} required hint />
      </Field>
      <Field label={w.password} htmlFor="password" hint={w.passwordHint}>
        <TextInput name="password" type="password" minLength={10} maxLength={128} autoComplete="new-password" required hint />
      </Field>
    </>
  );
}

/** What a login may add, chosen by the Global Admin. */
function RightTicks({ people = false, logins = false }: { people?: boolean; logins?: boolean }) {
  const w = useT().logins;
  return (
    <fieldset className="fs-group">
      <legend>{w.rights}</legend>
      <label className="fs-check">
        <input type="checkbox" name="addsPeople" value="1" defaultChecked={people} />
        <span>{w.mayAddPeople}</span>
      </label>
      <label className="fs-check">
        <input type="checkbox" name="addsLogins" value="1" defaultChecked={logins} />
        <span>
          {w.mayAddLogins}
          <small>{w.mayAddLoginsHint}</small>
        </span>
      </label>
    </fieldset>
  );
}

/** The fields of a new login, inside a person's form. A driver gets the messages of their own trips anyway. */
export function LoginFields({ drives, ga }: { drives: boolean; ga: boolean }) {
  const w = useT().logins;
  const [chosen, setChosen] = useState<string | null>(null);
  return (
    <div className="fs-cat">
      <h3>{w.one}</h3>
      <NewKey />
      <Field label={w.label} htmlFor="label" hint={w.labelNote}>
        <select id="label" name="label" value={chosen ?? (drives ? "none" : "pa")} onChange={(e) => setChosen(e.target.value)} aria-describedby="label-hint">
          {(["pa", "none"] as const).map((k) => (
            <option key={k} value={k}>
              {w.labels[k]}
            </option>
          ))}
        </select>
      </Field>
      {ga ? <RightTicks /> : null}
    </div>
  );
}

/** The member's own login, on their page: the name is there already. */
export function MemberLoginForm() {
  const w = useT().logins;
  return (
    <ActionForm action={submitMemberLogin} submit={w.create} working={w.creating} className="form-card" keep>
      <NewKey />
    </ActionForm>
  );
}

/** What a login that is there may add. */
export function RightsForm({ id, people, logins }: { id: string; people: boolean; logins: boolean }) {
  const t = useT();
  return (
    <ActionForm action={rightsLogin} submit={t.people.save} working={t.people.saving} className="form-card">
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="peopleWas" value={people ? "1" : "0"} />
      <input type="hidden" name="loginsWas" value={logins ? "1" : "0"} />
      <RightTicks key={`${people} ${logins}`} people={people} logins={logins} />
    </ActionForm>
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

/** Which alerts this login gets. The member's are chosen on their own page; one that has them can give them up here. */
export function LabelPicker({ id, label }: { id: string; label: string }) {
  const w = useT().logins;
  return (
    <div className="pick-grid">
      {(["executive", "pa", "none"] as const).filter((k) => k !== "executive" || label === k).map((k) => (
        <QuickForm key={k} action={labelLogin} values={{ id, label: k, was: label }} className="pick" pressed={k === label}>
          {w.labels[k]}
        </QuickForm>
      ))}
    </div>
  );
}

/** The member has a login already that gets other alerts: from now on it is theirs. */
export function UseForMember({ id, label }: { id: string; label: string }) {
  const w = useT().logins;
  return (
    <QuickForm action={labelLogin} values={{ id, label: "executive", was: label }} className="btn-big btn-pri">
      {w.memberUse}
    </QuickForm>
  );
}
