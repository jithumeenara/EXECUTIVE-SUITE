"use client";

import { ActionForm } from "@/components/form";
import { useT } from "@/i18n/client";
import { saveMascotLogins } from "./actions";

/** One tick for each login. The form also sends what it showed, so only what was changed is written. */
export function MascotLoginsForm({ logins }: { logins: { id: string; name: string; allowed: boolean; on: boolean }[] }) {
  const w = useT().mascot;
  return (
    <ActionForm action={saveMascotLogins} submit={w.save} working={w.saving} className="form-card" keep>
      <fieldset className="field">
        <legend>{w.name}</legend>
        {logins.map((l) => (
          <label key={l.id} className="fs-check">
            <input type="hidden" name="shown" value={`${l.id}:${l.allowed ? 1 : 0}`} />
            <input type="checkbox" name="login" value={l.id} defaultChecked={l.allowed} />
            <span>
              {l.name}
              {l.allowed && !l.on ? <small>{w.whoSelf}</small> : null}
            </span>
          </label>
        ))}
      </fieldset>
    </ActionForm>
  );
}
