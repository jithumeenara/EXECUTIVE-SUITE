"use client";

import { KeyRound } from "lucide-react";
import { DialogButton } from "@/components/dialog";
import { ActionForm, SubmitButton, TextField, useFormCtx } from "@/components/form";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";
import { AccessFields, type AccessValues, type LoginEnd } from "./access-fields";
import { giveStaffLogin, saveStaffAccess } from "./login-actions";

export interface ExecutiveOption {
  id: string;
  name: string;
}

function Executives({ options, chosen }: { options: ExecutiveOption[]; chosen: string[] }) {
  const t = useT().staffLogin;
  const error = useFormCtx().state.fieldErrors?.executiveIds;
  return (
    <fieldset>
      <legend className="mb-1.5 text-sm font-semibold text-ink-soft">
        {t.executives}
        <span className="text-brand-600"> *</span>
      </legend>
      <div className="divide-y divide-line rounded-xl border border-line-strong">
        {options.map((e) => (
          <label key={e.id} className="flex min-h-11 cursor-pointer items-center gap-3 px-3 py-2.5 text-sm">
            <input type="checkbox" name="executiveIds" value={e.id} defaultChecked={chosen.includes(e.id)} className="size-5 shrink-0 accent-fill" />
            <span className="min-w-0 break-words font-semibold">{e.name}</span>
          </label>
        ))}
      </div>
      {error && <p className="mt-1.5 text-sm font-medium text-brand-700">{error}</p>}
    </fieldset>
  );
}

/** "Give a login": user name, first password, what they see and for whom. */
export function GiveLogin({ driverId, name, defaults, end, executives, allowAdmin }: { driverId: string; name: string; defaults: AccessValues; end: LoginEnd; executives: ExecutiveOption[]; allowAdmin: boolean }) {
  const t = useT().staffLogin;
  return (
    <DialogButton label={t.give} title={fmt(t.giveTitle, { name })} icon={<KeyRound className="size-4" aria-hidden="true" />}>
      <ActionForm action={giveStaffLogin} closeOnSuccess>
        <input type="hidden" name="driverId" value={driverId} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField label={t.login} name="login" required autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={200} hint={t.loginHint} />
          {/* Shown as typed: whoever gives the login has to tell it to the person. */}
          <TextField label={t.password} name="password" required autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={128} hint={t.passwordHint} />
        </div>
        <AccessFields values={defaults} end={end} allowAdmin={allowAdmin}>
          <Executives options={executives} chosen={executives.length === 1 ? [executives[0].id] : []} />
        </AccessFields>
        <SubmitButton className="w-full sm:w-auto">{t.create}</SubmitButton>
      </ActionForm>
    </DialogButton>
  );
}

/** The access of a login that exists. */
export function AccessForm({ driverId, values, end, executives, chosen, allowAdmin }: { driverId: string; values: AccessValues; end: LoginEnd; executives: ExecutiveOption[]; chosen: string[]; allowAdmin: boolean }) {
  const t = useT().staffLogin;
  return (
    <ActionForm action={saveStaffAccess}>
      <input type="hidden" name="driverId" value={driverId} />
      <AccessFields values={values} end={end} allowAdmin={allowAdmin}>
        <Executives options={executives} chosen={chosen} />
      </AccessFields>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <SubmitButton>{t.save}</SubmitButton>
        <p className="text-xs text-muted">{t.roleChange}</p>
      </div>
    </ActionForm>
  );
}
