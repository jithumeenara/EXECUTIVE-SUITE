"use client";

import { useState, type ReactNode } from "react";

import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { ActionForm, Field, AskForm, QuickForm, TextInput } from "@/components/form";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { checkBot, saveBot, saveGoogleKey, setDailyLimit, setGoogleOn } from "./actions";

/** One key or bot as a row: "+ Add" until there is one, then a tick with "Added"; a tap opens the field. */
function Slot({ name, add, added, children }: { name: string; add: string; added: string | null; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`list-row row-button press key-row${added === null ? " key-add" : ""}`} aria-haspopup="dialog" onClick={() => setOpen(true)}>
        <Icon name={added === null ? "add" : "check"} />
        <span>
          {added === null ? add : name}
          {added === null ? null : <small>{added}</small>}
        </span>
        {added === null ? null : <Icon name="edit" />}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={name}>
        {open ? (
          <>
            <h2 className="sheet-title">{name}</h2>
            {children}
          </>
        ) : null}
      </Sheet>
    </>
  );
}

/** A Google key: typed once, never shown again. `when`: saved then; null when there is none. */
export function KeyForm({ which, when, was }: { which: "server" | "browser"; when: string | null; was: string }) {
  const t = useT();
  const w = t.system;
  const server = which === "server";
  const set = when !== null;
  // Saved or removed: the row comes back with another `was`, and its sheet is over.
  return (
    <Slot key={was} name={server ? w.serverKeyName : w.mapKeyName} add={server ? w.addServerKey : w.addMapKey} added={set ? fmt(w.added, { what: when }) : null}>
      <ActionForm action={saveGoogleKey} submit={server ? (set ? w.replaceKey : w.saveKey) : set ? w.replaceMapKey : w.saveMapKey} working={w.saving}>
        <input type="hidden" name="which" value={which} />
        <input type="hidden" name="was" value={was} />
        <Field label={server ? w.serverKey : w.mapKey} hint={server ? w.serverKeyHint : w.mapKeyHint} htmlFor={`key-${which}`}>
          <TextInput id={`key-${which}`} aria-describedby={`key-${which}-hint`} name="key" type="password" autoComplete="off" spellCheck={false} maxLength={200} hint placeholder={set ? w.keyKept : ""} />
        </Field>
      </ActionForm>
      {set ? (
        <AskForm action={saveGoogleKey} ask={t.ask.remove} about={server ? w.removeKey : w.removeMapKey} values={{ which, remove: "1", was }} className="prog-delete press">
          <Icon name="remove" /> {server ? w.removeKey : w.removeMapKey}
        </AskForm>
      ) : null}
    </Slot>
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

/** The Telegram bot's token: typed once, never shown again. `name`: the bot there is, or null. */
export function BotForm({ name, was }: { name: string | null; was: string }) {
  const t = useT();
  const w = t.system;
  const set = name !== null;
  return (
    <div className="list-box">
      <Slot key={was} name={w.bot} add={w.addBot} added={set ? fmt(w.added, { what: `@${name}` }) : null}>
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
      </Slot>
    </div>
  );
}
