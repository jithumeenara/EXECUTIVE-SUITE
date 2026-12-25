"use client";

import { ActionForm, Field, TextInput } from "@/components/form";
import { HereButton } from "@/components/here-button";
import { useT } from "@/i18n/client";
import { ORGANISER_KINDS } from "@/lib/organiser-link";
import { sendProgramme } from "./actions";

/** The programme as the organiser writes it. The answer never says whether the time is free. */
export function OrganiserForm({ token, today }: { token: string; today: string }) {
  const t = useT();
  const w = t.prog;
  const o = t.organiser;
  return (
    <ActionForm action={sendProgramme} submit={o.send} working={o.sending} keep className="prog-form">
      <input type="hidden" name="token" value={token} />
      <fieldset className="kind-chips">
        <legend>{w.kind}</legend>
        {ORGANISER_KINDS.map((k) => (
          <label key={k} className="kind-chip">
            <input type="radio" name="kind" value={k} defaultChecked={k === "function"} />
            {w.kinds[k]}
          </label>
        ))}
      </fieldset>
      <Field label={w.title} htmlFor="title">
        <TextInput name="title" autoComplete="off" maxLength={200} required />
      </Field>
      <Field label={o.organisation} htmlFor="invitedBy">
        <TextInput name="invitedBy" autoComplete="organization" maxLength={200} />
      </Field>
      <Field label={w.date} htmlFor="date">
        <TextInput name="date" type="date" min={today} required />
      </Field>
      <div className="two">
        <Field label={w.start} htmlFor="start">
          <TextInput name="start" type="time" required />
        </Field>
        <Field label={w.end} htmlFor="end">
          <TextInput name="end" type="time" required />
        </Field>
      </div>
      <Field label={w.place} hint={o.hereHint} htmlFor="place">
        <TextInput name="place" autoComplete="off" maxLength={300} placeholder={w.placeHint} hint required />
        <HereButton field="place" />
      </Field>
      <Field label={o.yourName} htmlFor="contactName">
        <TextInput name="contactName" autoComplete="name" maxLength={120} required />
      </Field>
      <Field label={o.yourPhone} htmlFor="contactPhone">
        <TextInput name="contactPhone" type="tel" inputMode="tel" autoComplete="tel" maxLength={40} required />
      </Field>
      <Field label={w.description} htmlFor="description">
        <textarea id="description" name="description" className="input" rows={3} maxLength={2000} />
      </Field>
    </ActionForm>
  );
}
