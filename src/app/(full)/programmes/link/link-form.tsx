"use client";

import { WhatsAppLink } from "@/components/ui/contact";
import { useActionState, useState } from "react";
import { Answer, Field } from "@/components/form";
import { useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { FIRST_VALID, untilText, VALID_FOR } from "@/lib/organiser-link";
import { kindName } from "@/lib/kinds";
import { createOrganiserLink } from "./actions";

/** Chooses how long the link works, makes it, and shows it once to copy or to send by WhatsApp. */
export function LinkForm({ id, member, kinds, onAgain }: { /** In a popup, which gives the next one its own id. */ onAgain?: () => void; id: string; member: string | null; kinds: string[] }) {
  const t = useT();
  const w = t.organiser;
  const [answer, run, pending] = useActionState(createOrganiserLink, null);
  const [copied, setCopied] = useState(false);
  const [again, setAgain] = useState<string | null>(null);
  const made = answer?.made && answer.made.id !== again ? answer.made : null;

  if (made) {
    // Made after a tap, so this runs in the browser only.
    const url = `${location.origin}${made.path}`;
    const time = untilText(new Date(made.until), new Date());
    const text = `${member ? fmt(w.messageFor, { member, time }) : fmt(w.message, { time })}\n${url}`;
    const copy = async () => {
      try {
        await navigator.clipboard.writeText(url);
        setCopied(true);
      } catch {
        setCopied(false);
      }
    };
    const another = () => {
      if (onAgain) return onAgain();
      setAgain(made.id);
      setCopied(false);
    };
    return (
      <div className="form-card link-made">
        <p role="status">
          <b>{w.ready}</b>
          <small>{fmt(w.readyHint, { time })}</small>
        </p>
        <input className="input" readOnly aria-label={w.address} value={url} onFocus={(e) => e.currentTarget.select()} />
        <WhatsAppLink to="" text={text}>
          {w.whatsapp}
        </WhatsAppLink>
        <button type="button" className="btn-big btn-sec" onClick={copy}>
          {copied ? t.prog.copied : t.prog.copy}
        </button>
        <button type="button" className="here-btn press" onClick={another}>
          {w.another}
        </button>
      </div>
    );
  }
  return (
    <form action={run} className="form form-card" aria-busy={pending || undefined}>
      <input type="hidden" name="id" value={id} />
      <fieldset className="kind-chips">
        <legend>{w.kindFor}</legend>
        {kinds.map((k) => (
          <label key={k} className="kind-chip">
            <input type="radio" name="kind" value={k} required />
            {kindName(t, k)}
          </label>
        ))}
      </fieldset>
      <fieldset className="kind-chips">
        <legend>{w.validFor}</legend>
        {VALID_FOR.map((m) => (
          <label key={m} className="kind-chip">
            <input type="radio" name="minutes" value={m} defaultChecked={m === FIRST_VALID} />
            {w.lengths[`m${m}`]}
          </label>
        ))}
      </fieldset>
      <Field label={w.forWhom} hint={w.forWhomHint} htmlFor="forWhom">
        <input id="forWhom" name="forWhom" className="input" autoComplete="off" maxLength={120} aria-describedby="forWhom-hint" />
      </Field>
      <Answer state={answer?.result ?? null} />
      <button type="submit" className="btn-big btn-pri" disabled={pending}>
        {pending ? w.making : w.make}
      </button>
    </form>
  );
}
