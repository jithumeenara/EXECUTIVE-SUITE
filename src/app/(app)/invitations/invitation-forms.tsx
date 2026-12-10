"use client";

import Link from "next/link";
import { ActionForm, FormActions, SelectField, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { buttonClass } from "@/components/ui";
import { DECISION_NOTE_MAX, INVITATION_CHANNEL, INVITATION_CHANNELS, type InvitationStatusValue } from "@/lib/invitations";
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
  return (
    <ActionForm action={saveInvitation}>
      {values.id && <input type="hidden" name="id" value={values.id} />}
      {values.version !== undefined && <input type="hidden" name="version" value={values.version} />}
      {executives.length > 1 ? (
        <SelectField label="Executive" name="executiveId" defaultValue={values.executiveId} options={executives} required />
      ) : (
        <input type="hidden" name="executiveId" value={values.executiveId} />
      )}
      <TextField label="Event" name="eventTitle" required defaultValue={values.eventTitle} maxLength={200} placeholder="e.g. Annual day of Govt. HSS Varkala" />
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Invited by" name="fromName" required defaultValue={values.fromName} maxLength={120} placeholder="Name of the person who signed" />
        <TextField label="Organisation" name="organisation" defaultValue={values.organisation} maxLength={160} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Starts" name="eventStart" type="datetime-local" defaultValue={values.eventStart} hint="India time. Leave empty if not known yet." />
        <TextField label="Ends" name="eventEnd" type="datetime-local" defaultValue={values.eventEnd} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField label="Venue" name="venueId" defaultValue={values.venueId} placeholder="Not in the list" options={venues} />
        <TextField label="Place" name="place" defaultValue={values.place} maxLength={200} hint="If the venue is not in the list." />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <TextField label="Received on" name="receivedOn" type="date" required defaultValue={values.receivedOn} />
        <SelectField label="Came by" name="channel" defaultValue={values.channel} options={INVITATION_CHANNELS.map((c) => ({ value: c, label: INVITATION_CHANNEL[c] }))} />
        <TextField label="Reply by" name="replyBy" type="date" defaultValue={values.replyBy} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField label="Letter or file number" name="reference" defaultValue={values.reference} maxLength={60} />
        <TextField label="Organiser phone" name="contactPhone" type="tel" defaultValue={values.contactPhone} />
      </div>
      <TextAreaField label="Notes" name="notes" defaultValue={values.notes} maxLength={2000} hint="What they ask for (chief guest, inauguration, speech), expected crowd, dress code…" />
      <FormActions>
        <Link href={cancelHref} className={buttonClass("secondary")}>
          Cancel
        </Link>
        <SubmitButton>{values.id ? "Save invitation" : "Add to register"}</SubmitButton>
      </FormActions>
    </ActionForm>
  );
}

const DECISION_BUTTON: Partial<Record<InvitationStatusValue, { label: string; variant: "primary" | "secondary" }>> = {
  ACCEPTED: { label: "Accept", variant: "primary" },
  DECLINED: { label: "Decline", variant: "secondary" },
  CONSIDERING: { label: "Under consideration", variant: "secondary" },
  RECEIVED: { label: "Back to received", variant: "secondary" },
};

/** Decision buttons with one optional note (kept in the register and the audit log). */
export function InvitationDecisionForm({ id, allowed }: { id: string; allowed: InvitationStatusValue[] }) {
  return (
    <ActionForm action={setInvitationStatus}>
      <input type="hidden" name="id" value={id} />
      <TextAreaField label="Note (optional)" name="note" rows={2} maxLength={DECISION_NOTE_MAX} hint="For example: “Regret: already in Delhi that day” or “Accepted for 20 minutes only”." />
      <div className="flex flex-wrap gap-2">
        {allowed.map((s) => {
          const b = DECISION_BUTTON[s]!;
          return (
            <SubmitButton key={s} name="status" value={s} variant={b.variant}>
              {b.label}
            </SubmitButton>
          );
        })}
      </div>
    </ActionForm>
  );
}
