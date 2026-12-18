"use client";

import Link from "next/link";
import { useState } from "react";
import { NotebookPen, Paperclip, Plus, Users } from "lucide-react";
import { FormFold } from "@/components/form-fold";
import { ActionForm, FormActions, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_BYTES } from "@/lib/attachment-rules";
import { MAX_CONTACTS, contactField } from "@/lib/programme-contacts";
import { useT } from "@/i18n/client";
import { ContactFields, type ContactFormValue } from "./contact-fields";
import { saveProgramme } from "./actions";
import { SlotCheck } from "./slot-check";
import { VenueField } from "./venue-field";
import { KindChoice, useKind } from "./kind-choice";
import { PrivacyChoice } from "./[id]/privacy-editor";
import type { ProgrammeKind } from "@/lib/programme-kind";

export interface ProgrammeFormValues {
  id?: string;
  version?: number;
  executiveId: string;
  title: string;
  venueId: string;
  officialStart: string;
  officialEnd: string;
  status: string;
  kind: ProgrammeKind;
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
  google,
  privacyChoice = false,
}: {
  values: ProgrammeFormValues;
  /** Confirmed programme, edited by someone who is not an approver: a new time or venue goes for approval. */
  approvalNeeded?: boolean;
  /** New programme made from an accepted invitation: links the two when saved. */
  invitationId?: string;
  executives: { value: string; label: string }[];
  venues: { value: string; label: string }[];
  cancelHref: string;
  /** The office has a Google Maps key: a new place can be found by its name. */
  google: boolean;
  /** A new programme made by an Admin: who sees it, from the start. */
  privacyChoice?: boolean;
}) {
  const t = useT();
  const f = t.programmeForm;
  const [noticeTooBig, setNoticeTooBig] = useState(false);
  // A new programme guesses its kind from the title until somebody picks one.
  const kind = useKind(values.kind, !values.id);
  return (
    <ActionForm action={saveProgramme}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {values.version !== undefined && <input type="hidden" name="version" value={values.version} />}
      {invitationId && <input type="hidden" name="invitationId" value={invitationId} />}
      {executives.length > 1 ? (
        <SelectField label={f.executive} name="executiveId" defaultValue={values.executiveId} options={executives} required />
      ) : (
        <input type="hidden" name="executiveId" value={values.executiveId} />
      )}
      <TextField label={f.name} name="title" required defaultValue={values.title} maxLength={200} placeholder={f.namePlaceholder} autoComplete="off" onChange={(e) => kind.guess(e.currentTarget.value)} />
      <KindChoice value={kind.kind} onPick={kind.pick} />
      {privacyChoice && !values.id && <PrivacyChoice />}
      <div>
        <VenueField
          venues={venues}
          defaultValue={values.venueId}
          google={google}
          text={{ label: f.venue, choose: f.chooseVenue, search: f.searchVenue, placeholder: f.searchPlaceholder, none: f.noVenue, one: f.oneVenue, many: f.venues }}
        />
        <Link href="/venues/new" className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-brand-700 hover:underline pointer-coarse:min-h-[44px]">
          <Plus className="size-4" aria-hidden="true" /> {f.addVenue}
        </Link>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          label={f.start}
          name="officialStart"
          type="datetime-local"
          required
          defaultValue={values.officialStart}
          hint={f.startHint}
          onChange={(e) => {
            const end = e.currentTarget.form?.elements.namedItem("officialEnd") as HTMLInputElement | null;
            if (end && !end.value) end.value = plusHour(e.currentTarget.value);
          }}
        />
        <TextField label={f.end} name="officialEnd" type="datetime-local" required defaultValue={values.officialEnd} />
      </div>
      <SlotCheck />
      {approvalNeeded && (
        <div className="space-y-3 rounded-lg border border-line bg-canvas p-4">
          <p className="text-sm">
            <span className="font-semibold">{f.confirmed}</span> {f.confirmedHint}
          </p>
          <TextAreaField label={f.changeReason} name="changeReason" rows={2} maxLength={500} hint={f.changeReasonHint} />
        </div>
      )}
      {!values.id && (
        <SelectField
          label={f.status}
          name="status"
          defaultValue={values.status}
          options={(["DRAFT", "PLANNED", "CONFIRMED"] as const).map((s) => ({ value: s, label: t.status[s] }))}
          hint={f.statusHint}
        />
      )}
      <div className="divide-y divide-line rounded-xl border border-line">
        <FormFold
          icon={<Users />}
          title={f.contacts}
          empty={f.contactsEmpty}
          initial={values.contacts.map((c) => c.name).filter(Boolean).join(", ")}
          fields={["contact."]}
          said={(fd) =>
            Array.from({ length: MAX_CONTACTS }, (_, i) => String(fd.get(contactField(i, "name")) ?? "").trim() || String(fd.get(contactField(i, "phone")) ?? "").trim())
              .filter(Boolean)
              .join(", ")
          }
        >
          <ContactFields initial={values.contacts} />
        </FormFold>
        {!values.id && (
          <FormFold
            icon={<Paperclip />}
            title={f.notice}
            empty={f.noticeEmpty}
            fields={["notice"]}
            said={(fd) => {
              const file = fd.get("notice");
              return file instanceof File ? file.name : "";
            }}
          >
            <TextField
              label={f.noticeLabel}
              name="notice"
              type="file"
              accept={ATTACHMENT_ACCEPT}
              hint={f.noticeHint}
              className="[&_input]:h-auto [&_input]:py-2 [&_input]:file:mr-3 [&_input]:file:rounded-md [&_input]:file:border-0 [&_input]:file:bg-brand-50 [&_input]:file:px-3 [&_input]:file:py-1.5 [&_input]:file:font-semibold [&_input]:file:text-brand-700"
              onChange={(e) => {
                const file = e.currentTarget.files?.[0];
                const big = Boolean(file && file.size > ATTACHMENT_MAX_BYTES);
                setNoticeTooBig(big);
                if (big) e.currentTarget.value = "";
              }}
            />
            {noticeTooBig && (
              <p role="alert" className="mt-1 text-sm font-medium text-brand-700">
                {f.noticeTooBig}
              </p>
            )}
          </FormFold>
        )}
        <FormFold
          icon={<NotebookPen />}
          title={f.details}
          empty={f.detailsEmpty}
          initial={values.description || values.notes}
          fields={["description", "notes"]}
          said={(fd) => String(fd.get("description") ?? "").trim() || String(fd.get("notes") ?? "").trim()}
        >
          <div className="space-y-4">
            <TextAreaField label={f.description} name="description" defaultValue={values.description} maxLength={4000} />
            <TextAreaField label={f.notes} name="notes" defaultValue={values.notes} maxLength={4000} hint={f.notesHint} />
          </div>
        </FormFold>
      </div>
      <FormActions>
        <Link href={cancelHref} className={buttonClass("secondary")}>
          {f.cancel}
        </Link>
        <SubmitButton>{values.id ? f.saveChanges : f.create}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}
