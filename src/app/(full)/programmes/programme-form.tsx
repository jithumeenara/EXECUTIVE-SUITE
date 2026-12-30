"use client";

import { useState } from "react";
import { FilePick, withFile } from "@/components/file-pick";
import { ActionForm, Field, TextInput, useInvalid } from "@/components/form";
import { TimeField } from "@/components/time-field";
import { HereButton } from "@/components/here-button";
import { useT } from "@/i18n/client";
import { ATTACHMENT_ACCEPT } from "@/lib/attachment-rules";
import { QuietCheck } from "@/components/sitting";
import { isSitting, KIND_NAME_MAX, kindName, NEW_KIND, PRIVATE } from "@/lib/kinds";
import { saveProgramme } from "./actions";

export interface FormValues {
  id?: string;
  version?: number;
  kind: string;
  title: string;
  date: string;
  start: string;
  /** The time asked for by the organisers; empty = at the start. */
  reach: string;
  /** A sitting of the house: its end, and whether the member's messages wait. */
  until?: string;
  quiet?: boolean;
  /** The name of the place, and below it its Google Maps link or position. */
  place: string;
  placeLink?: string;
  contactName: string;
  contactPhone: string;
  description: string;
  files: string[];
}

/** The office's own types, and one typed here for the first time. */
function Kinds({ value, kinds, locked }: { value: string; kinds: string[]; locked: boolean }) {
  const t = useT();
  const bad = useInvalid("kind");
  const [now, setNow] = useState(value);
  return (
    <fieldset className="kind-chips" aria-invalid={bad || undefined}>
      <legend>{t.prog.kind}</legend>
      {kinds.map((k) => (
        <label key={k} className="kind-chip">
          <input type="radio" name="kind" value={k} checked={k === now} onChange={() => setNow(k)} />
          {kindName(t, k)}
        </label>
      ))}
      {locked ? null : (
        <label className="kind-chip">
          <input type="radio" name="kind" value={NEW_KIND} checked={now === NEW_KIND} onChange={() => setNow(NEW_KIND)} />
          + {t.kindSet.add}
        </label>
      )}
      {now === NEW_KIND ? (
        <div className="kind-new">
          <TextInput name="newKind" aria-label={t.kindSet.name} placeholder={t.kindSet.name} maxLength={KIND_NAME_MAX} autoComplete="off" autoFocus required />
        </div>
      ) : null}
      {now === PRIVATE ? <p className="field-hint">{t.prog.privateNote}</p> : null}
    </fieldset>
  );
}

function Description({ value }: { value: string }) {
  const bad = useInvalid("description");
  return <textarea id="description" name="description" className="input" rows={3} maxLength={2000} defaultValue={value} aria-invalid={bad || undefined} />;
}

const send = withFile(saveProgramme);

/** The programme form (cal-07): kind, name, date, official start and the asked time, place, contact, description, file. */
export function ProgrammeForm({ values, kinds, invitation = false, locked = false, workId }: { values: FormValues; kinds: string[]; /** Private, and not theirs to open to everybody: the type stays. */ locked?: boolean; invitation?: boolean; /** A stop at this work of ours. */ workId?: string }) {
  const t = useT();
  const w = t.prog;
  const editing = !!values.id;
  const sitting = isSitting(values.kind);
  return (
    <ActionForm
      action={send}
      submit={editing ? w.saveEdit : w.save}
      working={w.saving}
      keep
      anyway={editing ? w.anywayEdit : w.anyway}
      names={{ title: w.title, date: w.date, start: w.start }}
      className="prog-form"
    >
      {editing ? (
        <>
          <input type="hidden" name="id" value={values.id} />
          <input type="hidden" name="version" value={values.version} />
          <input type="hidden" name="placeWas" value={values.place} />
          <input type="hidden" name="linkWas" value={values.placeLink ?? ""} />
        </>
      ) : null}
      {invitation ? <input type="hidden" name="mode" value="invitation" /> : null}
      {workId ? <input type="hidden" name="workId" value={workId} /> : null}
      {sitting ? <input type="hidden" name="kind" value={values.kind} /> : <Kinds value={values.kind} kinds={kinds} locked={locked} />}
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
          <TimeField name="start" value={values.start} required />
        </Field>
        {sitting ? (
          <Field label={t.where.ends} htmlFor="until">
            <TimeField name="until" value={values.until ?? ""} required />
          </Field>
        ) : (
          <Field label={w.reach} htmlFor="reach">
            <TimeField name="reach" value={values.reach} sameAs="start" describedBy="reach-hint" />
          </Field>
        )}
      </div>
      {sitting ? (
        <QuietCheck on={!!values.quiet} />
      ) : (
        <p id="reach-hint" className="field-hint two-hint">
          {w.reachHint}
        </p>
      )}
      <Field label={w.place} htmlFor="place">
        <TextInput name="place" defaultValue={values.place} autoComplete="off" maxLength={300} placeholder={w.placeHint} />
      </Field>
      <Field label={w.placeLink} htmlFor="placeLink">
        <HereButton field="placeLink">
          <TextInput name="placeLink" defaultValue={values.placeLink} autoComplete="off" maxLength={2000} placeholder={w.placeLinkHint} />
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
        <FilePick prompt={w.filePrompt} accept={ATTACHMENT_ACCEPT} describedBy={values.files.length ? "file-hint" : undefined} />
      </Field>
    </ActionForm>
  );
}
