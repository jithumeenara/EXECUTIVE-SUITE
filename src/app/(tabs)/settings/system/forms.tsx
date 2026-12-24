"use client";

import { ActionForm, Field, QuickForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { saveGoogleKey, setDailyLimit, setGoogleOn } from "./actions";

/** The server key: typed once, never shown again. */
export function KeyForm({ set, was }: { set: boolean; was: string }) {
  const t = useT();
  const w = t.system;
  // Two forms side by side, never one inside the other.
  return (
    <>
      <ActionForm action={saveGoogleKey} submit={set ? w.replaceKey : w.saveKey} working={w.saving}>
        <input type="hidden" name="was" value={was} />
        <Field label={w.serverKey} hint={w.serverKeyHint} htmlFor="key">
          <TextInput name="key" type="password" autoComplete="off" spellCheck={false} maxLength={200} hint placeholder={set ? w.keyKept : ""} />
        </Field>
      </ActionForm>
      {set ? (
        <QuickForm action={saveGoogleKey} values={{ remove: "1", was }} className="prog-delete press">
          {w.removeKey}
        </QuickForm>
      ) : null}
    </>
  );
}

export function OnSwitch({ on }: { on: boolean }) {
  const t = useT();
  const w = t.system;
  return (
    <QuickForm action={setGoogleOn} values={{ on: on ? "0" : "1", was: on ? "1" : "0" }} className="btn-big btn-sec" pressed={on}>
      {on ? w.turnOff : w.turnOn}
    </QuickForm>
  );
}

export function LimitForm({ limit, free, was }: { limit: string; free: number; was: string }) {
  const t = useT();
  const w = t.system;
  return (
    <ActionForm action={setDailyLimit} submit={w.saveLimit} working={w.saving}>
      <input type="hidden" name="was" value={was} />
      <Field label={w.limit} hint={fmt(w.limitHint, { n: free })} htmlFor="limit">
        <TextInput name="limit" inputMode="numeric" maxLength={4} defaultValue={limit} hint />
      </Field>
    </ActionForm>
  );
}
