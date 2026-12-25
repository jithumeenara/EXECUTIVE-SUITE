"use client";

import { Icon } from "@/components/ui/icons";
import { ActionForm, Field, AskForm, QuickForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { checkBot, saveBot, saveGoogleKey, setDailyLimit, setGoogleOn } from "./actions";

/** A Google key: typed once, never shown again. */
export function KeyForm({ which, set, was }: { which: "server" | "browser"; set: boolean; was: string }) {
  const t = useT();
  const w = t.system;
  // Two forms side by side, never one inside the other.
  return (
    <>
      <ActionForm action={saveGoogleKey} submit={which === "server" ? (set ? w.replaceKey : w.saveKey) : set ? w.replaceMapKey : w.saveMapKey} working={w.saving}>
        <input type="hidden" name="which" value={which} />
        <input type="hidden" name="was" value={was} />
        <Field label={which === "server" ? w.serverKey : w.mapKey} hint={which === "server" ? w.serverKeyHint : w.mapKeyHint} htmlFor={`key-${which}`}>
          <TextInput id={`key-${which}`} aria-describedby={`key-${which}-hint`} name="key" type="password" autoComplete="off" spellCheck={false} maxLength={200} hint placeholder={set ? w.keyKept : ""} />
        </Field>
      </ActionForm>
      {set ? (
        <AskForm action={saveGoogleKey} ask={t.ask.remove} about={which === "server" ? w.removeKey : w.removeMapKey} values={{ which, remove: "1", was }} className="prog-delete press">
          <Icon name="remove" /> {which === "server" ? w.removeKey : w.removeMapKey}
        </AskForm>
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

/** Asks Telegram and the worker whether the bot works now. */
export function CheckBot() {
  const w = useT().system;
  return (
    <ActionForm action={checkBot} submit={w.checkBot} working={w.checking} className="sys-check">
      {null}
    </ActionForm>
  );
}

/** The Telegram bot's token: typed once, never shown again. */
export function BotForm({ set, was }: { set: boolean; was: string }) {
  const t = useT();
  const w = t.system;
  return (
    <>
      <ActionForm action={saveBot} submit={set ? w.replaceBot : w.saveBot} working={w.saving}>
        <input type="hidden" name="was" value={was} />
        <Field label={w.botToken} hint={w.botTokenHint} htmlFor="token">
          <TextInput name="token" type="password" autoComplete="off" spellCheck={false} maxLength={200} hint placeholder={set ? w.keyKept : ""} />
        </Field>
      </ActionForm>
      {set ? (
        <AskForm action={saveBot} ask={t.ask.remove} about={w.removeBot} values={{ remove: "1", was }} className="prog-delete press">
          <Icon name="remove" /> {w.removeBot}
        </AskForm>
      ) : null}
    </>
  );
}
