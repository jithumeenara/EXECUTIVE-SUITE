"use client";

import Link from "next/link";
import { useState } from "react";
import { ActionForm, FormActions, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { PROGRAMME_STATUS } from "@/lib/labels";
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_BYTES } from "@/lib/attachment-rules";
import { ContactFields, type ContactFormValue } from "./contact-fields";
import { saveProgramme } from "./actions";
import { SlotCheck } from "./slot-check";

export interface ProgrammeFormValues {
  id?: string;
  version?: number;
  executiveId: string;
  title: string;
  venueId: string;
  officialStart: string;
  officialEnd: string;
  status: string;
  contacts: ContactFormValue[];
  description: string;
  notes: string;
}

/** Adds 60 minutes to "YYYY-MM-DDTHH:mm" (local string maths, no time zone involved). */
function plusHour(v: string) {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(v);
  if (!m) return "";
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 1, +m[5]));
  return d.toISOString().slice(0, 16);
}

export function ProgrammeForm({
  values,
  executives,
  venues,
  cancelHref,
  approvalNeeded = false,
  invitationId,
}: {
  values: ProgrammeFormValues;
  /** Confirmed programme, edited by someone who is not an approver: a new time or venue goes for approval. */
  approvalNeeded?: boolean;
  /** New programme made from an accepted invitation: links the two when saved. */
  invitationId?: string;
  executives: { value: string; label: string }[];
  venues: { value: string; label: string }[];
  cancelHref: string;
}) {
  const [noticeTooBig, setNoticeTooBig] = useState(false);
  return (
    <ActionForm action={saveProgramme}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {values.version !== undefined && <input type="hidden" name="version" value={values.version} />}
      {invitationId && <input type="hidden" name="invitationId" value={invitationId} />}
      {executives.length > 1 ? (
        <SelectField label="Executive" name="executiveId" defaultValue={values.executiveId} options={executives} required />
      ) : (
        <input type="hidden" name="executiveId" value={values.executiveId} />
      )}
      <TextField label="Programme title" name="title" required defaultValue={values.title} maxLength={200} placeholder="e.g. Inauguration of community hall" />
      <div>
        <SelectField label="Venue" name="venueId" defaultValue={values.venueId} placeholder="Choose a venue" options={venues} />
        <Link href="/venues/new" className="mt-1 inline-block text-sm font-semibold text-brand-700 hover:underline">
          + Add a new venue
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label="Official start"
          name="officialStart"
          type="datetime-local"
          required
          defaultValue={values.officialStart}
          hint="India time (IST)"
          onChange={(e) => {
            const end = e.currentTarget.form?.elements.namedItem("officialEnd") as HTMLInputElement | null;
            if (end && !end.value) end.value = plusHour(e.currentTarget.value);
          }}
        />
        <TextField label="Official end" name="officialEnd" type="datetime-local" required defaultValue={values.officialEnd} hint="Defaults to 1 hour after the start" />
      </div>
      <SlotCheck />
      {approvalNeeded && (
        <div className="space-y-3 rounded-lg border border-line bg-canvas p-4">
          <p className="text-sm">
            <span className="font-semibold">This programme is confirmed.</span> A new time or venue is sent to the Primary PA or Lead PA for approval; other details save straight away.
          </p>
          <TextAreaField label="Reason for a new time or venue" name="changeReason" rows={2} maxLength={500} hint="Needed only if you change the time or venue." />
        </div>
      )}
      {!values.id && (
        <SelectField
          label="Status"
          name="status"
          defaultValue={values.status}
          options={(["DRAFT", "PLANNED", "CONFIRMED"] as const).map((s) => ({ value: s, label: PROGRAMME_STATUS[s].label }))}
          hint="Draft = not yet agreed. Confirmed = organisers confirmed the time."
        />
      )}
      <ContactFields initial={values.contacts} />
      {!values.id && (
        <div>
          <TextField
            label="Notice or letter (optional)"
            name="notice"
            type="file"
            accept={ATTACHMENT_ACCEPT}
            hint="PDF or photo, up to 5 MB. More files can be added on the programme page."
            className="[&_input]:h-auto [&_input]:py-2 [&_input]:file:mr-3 [&_input]:file:rounded-md [&_input]:file:border-0 [&_input]:file:bg-brand-50 [&_input]:file:px-3 [&_input]:file:py-1.5 [&_input]:file:font-semibold [&_input]:file:text-brand-700"
            onChange={(e) => {
              const f = e.currentTarget.files?.[0];
              const big = Boolean(f && f.size > ATTACHMENT_MAX_BYTES);
              setNoticeTooBig(big);
              if (big) e.currentTarget.value = "";
            }}
          />
          {noticeTooBig && (
            <p role="alert" className="mt-1 text-sm font-medium text-brand-700">
              That file is larger than 5 MB. Choose a smaller file or a lower-resolution photo.
            </p>
          )}
        </div>
      )}
      <TextAreaField label="Description" name="description" defaultValue={values.description} />
      <TextAreaField label="Internal notes" name="notes" defaultValue={values.notes} hint="Visible to the office team and the executive." />
      <FormActions>
        <Link href={cancelHref} className={buttonClass("secondary")}>
          Cancel
        </Link>
        <SubmitButton>{values.id ? "Save changes" : "Create programme"}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
