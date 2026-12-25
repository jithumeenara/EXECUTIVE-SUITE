"use client";

import { ActionForm, Field, TextInput } from "@/components/form";
import { HereButton } from "@/components/here-button";
import { TimeField } from "@/components/time-field";
import { useT } from "@/i18n/client";
import type { OrganiserKind } from "@/lib/organiser-link";
import { sendProgramme } from "./actions";

/** The programme as the organiser writes it. The answer never says whether the time is free. */
export function OrganiserForm({ token, kind, today }: { token: string; kind: OrganiserKind; today: string }) {
  const t = useT();
  const w = t.prog;
  const o = t.organiser;
  return (
    <ActionForm action={sendProgramme} submit={o.send} working={o.sending} keep names={{ title: w.title, date: w.date, start: w.start }} className="prog-form">
      <input type="hidden" name="token" value={token} />
      {/* Chosen by the office when it made the link. */}
      <p className="add-kind">
        {w.kind}: <b>{w.kinds[kind]}</b>
      </p>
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
          <TimeField name="start" required />
        </Field>
        <Field label={w.reach} htmlFor="reach">
          <TimeField name="reach" sameAs="start" describedBy="reach-hint" />
        </Field>
      </div>
      <p id="reach-hint" className="field-hint two-hint">
        {o.reachHint}
      </p>
      <Field label={w.place} hint={o.hereHint} htmlFor="place">
        <TextInput name="place" autoComplete="off" maxLength={300} placeholder={w.placeHint} hint required />
      </Field>
      <Field label={w.placeLink} htmlFor="placeLink">
        <HereButton field="placeLink">
          <TextInput name="placeLink" autoComplete="off" maxLength={2000} placeholder={w.placeLinkHint} />
        </HereButton>
      </Field>
      <Field label={o.contactName} hint={o.contactHint} htmlFor="contactName">
        <TextInput name="contactName" autoComplete="off" maxLength={120} hint required />
      </Field>
      <Field label={o.contactPhone} htmlFor="contactPhone">
        <TextInput name="contactPhone" type="tel" inputMode="tel" autoComplete="off" maxLength={40} required />
      </Field>
      <Field label={w.description} htmlFor="description">
        <textarea id="description" name="description" className="input" rows={3} maxLength={2000} />
      </Field>
    </ActionForm>
  );
}
