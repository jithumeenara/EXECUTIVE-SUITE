"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { DECISION_NOTE_MAX, INVITATION_CHANNELS, type InvitationStatusValue } from "@/lib/invitations";
import { useT } from "@/i18n/client";
import { saveInvitation, setInvitationStatus } from "./actions";

export interface InvitationFormValues {
  id?: string;
  version?: number;
  executiveId: string;
  receivedOn: string;
  channel: string;
  reference: string;
  fromName: string;
  organisation: string;
  contactPhone: string;
  eventTitle: string;
  eventStart: string;
  eventEnd: string;
  venueId: string;
  place: string;
  replyBy: string;
  notes: string;
}

export function InvitationForm({
  values,
  executives,
  venues,
  cancelHref,
}: {
  values: InvitationFormValues;
  executives: { value: string; label: string }[];
  venues: { value: string; label: string }[];
  cancelHref: string;
}) {
  const t = useT().invitations;
  const f = t.form;
  return (
    <ActionForm action={saveInvitation}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {values.version !== undefined && <input type="hidden" name="version" value={values.version} />}
      {executives.length > 1 ? (
        <SelectField label={f.executive} name="executiveId" defaultValue={values.executiveId} options={executives} required />
      ) : (
        <input type="hidden" name="executiveId" value={values.executiveId} />
      )}
      <TextField label={f.event} name="eventTitle" required defaultValue={values.eventTitle} maxLength={200} placeholder={f.eventPlaceholder} />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={f.invitedBy} name="fromName" required defaultValue={values.fromName} maxLength={120} placeholder={f.invitedByPlaceholder} />
        <TextField label={f.organisation} name="organisation" defaultValue={values.organisation} maxLength={160} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={f.starts} name="eventStart" type="datetime-local" defaultValue={values.eventStart} hint={f.startsHint} />
        <TextField label={f.ends} name="eventEnd" type="datetime-local" defaultValue={values.eventEnd} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label={f.venue} name="venueId" defaultValue={values.venueId} placeholder={f.notInList} options={venues} />
        <TextField label={f.place} name="place" defaultValue={values.place} maxLength={200} hint={f.placeHint} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label={f.receivedOn} name="receivedOn" type="date" required defaultValue={values.receivedOn} />
        <SelectField label={f.cameBy} name="channel" defaultValue={values.channel} options={INVITATION_CHANNELS.map((c) => ({ value: c, label: t.channel[c] }))} />
        <TextField label={f.replyBy} name="replyBy" type="date" defaultValue={values.replyBy} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label={f.reference} name="reference" defaultValue={values.reference} maxLength={60} />
        <TextField label={f.organiserPhone} name="contactPhone" type="tel" defaultValue={values.contactPhone} />
      </div>
      <TextAreaField label={f.notes} name="notes" defaultValue={values.notes} maxLength={2000} hint={f.notesHint} />
      <FormActions>
        <Link href={cancelHref} className={buttonClass("secondary")}>
          {f.cancel}
        </Link>
        <SubmitButton>{values.id ? f.save : f.add}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}

const DECISION_BUTTON = {
  ACCEPTED: { key: "accept", variant: "primary" },
  DECLINED: { key: "decline", variant: "secondary" },
  CONSIDERING: { key: "considering", variant: "secondary" },
  RECEIVED: { key: "backToReceived", variant: "secondary" },
} as const satisfies Partial<Record<InvitationStatusValue, { key: string; variant: "primary" | "secondary" }>>;

/** Decision buttons with one optional note (kept in the register and the audit log). */
export function InvitationDecisionForm({ id, allowed }: { id: string; allowed: InvitationStatusValue[] }) {
  const t = useT().invitations.decision;
  return (
    <ActionForm action={setInvitationStatus}>
      <input type="hidden" name="id" value={id} />
      <TextAreaField label={t.noteLabel} name="note" rows={2} maxLength={DECISION_NOTE_MAX} hint={t.noteHint} />
      <div className="flex flex-wrap gap-2">
        {allowed.map((s) => {
          const b = DECISION_BUTTON[s];
          return (
            <SubmitButton key={s} name="status" value={s} variant={b.variant}>
              {t[b.key]}
            </SubmitButton>
          );
        })}
      </div>
    </ActionForm>
  );
}
