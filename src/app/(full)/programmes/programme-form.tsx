"use client";

import { ActionForm, Field, TextInput, useInvalid } from "@/components/form";
import { HereButton } from "@/components/here-button";
import { useT } from "@/i18n/client";
import { ATTACHMENT_ACCEPT } from "@/lib/attachment-rules";
import { KINDS, type Kind } from "@/lib/programme-rules";
import { saveProgramme } from "./actions";

export interface FormValues {
  id?: string;
  version?: number;
  kind: Kind;
  title: string;
  date: string;
  start: string;
  end: string;
  place: string;
  contactName: string;
  contactPhone: string;
  description: string;
  files: string[];
}

function Kinds({ value }: { value: Kind }) {
  const t = useT();
  const bad = useInvalid("kind");
  return (
    <fieldset className="kind-chips" aria-invalid={bad || undefined}>
      <legend>{t.prog.kind}</legend>
      {KINDS.map((k) => (
        <label key={k} className="kind-chip">
          <input type="radio" name="kind" value={k} defaultChecked={k === value} />
          {t.prog.kinds[k]}
        </label>
      ))}
    </fieldset>
  );
}

function Description({ value }: { value: string }) {
  const bad = useInvalid("description");
  return <textarea id="description" name="description" className="input" rows={3} maxLength={2000} defaultValue={value} aria-invalid={bad || undefined} />;
}

function FileInput() {
  const bad = useInvalid("file");
  return <input id="file" name="file" type="file" className="input input-file" accept={ATTACHMENT_ACCEPT} aria-invalid={bad || undefined} />;
}

/** The programme form (cal-07): kind, name, date, start and end, place, contact, description, file. */
export function ProgrammeForm({ values, invitation = false }: { values: FormValues; invitation?: boolean }) {
  const t = useT();
  const w = t.prog;
  const editing = !!values.id;
  return (
    <ActionForm action={saveProgramme} submit={editing ? w.saveEdit : w.save} working={w.saving} keep anyway={editing ? w.anywayEdit : w.anyway} className="prog-form">
      {editing ? (
        <>
          <input type="hidden" name="id" value={values.id} />
          <input type="hidden" name="version" value={values.version} />
          <input type="hidden" name="placeWas" value={values.place} />
        </>
      ) : null}
      {invitation ? <input type="hidden" name="mode" value="invitation" /> : null}
      <Kinds value={values.kind} />
      <Field label={w.title} htmlFor="title">
        <TextInput name="title" defaultValue={values.title} autoComplete="off" maxLength={200} required />
      </Field>
      {invitation ? (
        <Field label={w.invitedBy} htmlFor="invitedBy">
          <TextInput name="invitedBy" autoComplete="off" maxLength={200} />
        </Field>
      ) : null}
      <Field label={w.date} htmlFor="date">
        <TextInput name="date" type="date" defaultValue={values.date} required />
      </Field>
      <div className="two">
        <Field label={w.start} htmlFor="start">
          <TextInput name="start" type="time" defaultValue={values.start} required />
        </Field>
        <Field label={w.end} htmlFor="end">
          <TextInput name="end" type="time" defaultValue={values.end} required />
        </Field>
      </div>
      <Field label={w.place} htmlFor="place">
        <HereButton field="place">
          <TextInput name="place" defaultValue={values.place} autoComplete="off" maxLength={2000} placeholder={w.placeHint} />
        </HereButton>
      </Field>
      <Field label={w.contactName} htmlFor="contactName">
        <TextInput name="contactName" defaultValue={values.contactName} autoComplete="off" maxLength={120} />
      </Field>
      <Field label={w.contactPhone} htmlFor="contactPhone">
        <TextInput name="contactPhone" type="tel" inputMode="tel" defaultValue={values.contactPhone} autoComplete="off" maxLength={40} />
      </Field>
      <Field label={w.description} htmlFor="description">
        <Description value={values.description} />
      </Field>
      <Field label={w.file} htmlFor="file" hint={values.files.length ? values.files.map((f) => w.fileKept.replace("{name}", f)).join(" ") : undefined}>
        <FileInput />
      </Field>
    </ActionForm>
  );
}
