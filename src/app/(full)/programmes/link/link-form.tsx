"use client";

import { useActionState, useState } from "react";
import { Answer, Field } from "@/components/form";
import { useLocale, useT } from "@/i18n/client";
import { fmt } from "@/i18n/format";
import { FIRST_VALID, ORGANISER_KINDS, untilText, VALID_FOR } from "@/lib/organiser-link";
import { createOrganiserLink } from "./actions";

/** Chooses how long the link works, makes it, and shows it once to copy or to send by WhatsApp. */
export function LinkForm({ id, member }: { id: string; member: string | null }) {
  const t = useT();
  const locale = useLocale();
  const w = t.organiser;
  const [answer, run, pending] = useActionState(createOrganiserLink, null);
  const [copied, setCopied] = useState(false);
  const [again, setAgain] = useState<string | null>(null);
  const made = answer?.made && answer.made.id !== again ? answer.made : null;

  if (made) {
    // Made after a tap, so this runs in the browser only.
    const url = `${location.origin}${made.path}`;
    const time = untilText(new Date(made.until), new Date(), locale, t);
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
        <a className="btn-big btn-pri" href={`https://wa.me/?text=${encodeURIComponent(text)}`} target="_blank" rel="noopener noreferrer">
          {w.whatsapp}
        </a>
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
        {ORGANISER_KINDS.map((k) => (
          <label key={k} className="kind-chip">
            <input type="radio" name="kind" value={k} required />
            {t.prog.kinds[k]}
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
