"use client";

import { ActionForm, SubmitButton, TextAreaField } from "@/components/form";
import { cancelProgramme, decideChangeRequest, postponeProgramme } from "../actions";

/**
 * Cancelling always needs a reason. For a confirmed programme, a PA who is not the Primary PA
 * sends the cancellation for approval instead of cancelling directly.
 */
export function CancelProgrammeForm({ programmeId, needsApproval }: { programmeId: string; needsApproval: boolean }) {
  return (
    <details className="group w-full rounded-lg border border-line open:p-3 sm:w-auto [&:not([open])]:border-0">
      <summary className="inline-flex h-9 cursor-pointer list-none items-center rounded-lg bg-brand-600 px-3 text-sm font-semibold text-white hover:bg-brand-700 group-open:mb-3 group-open:bg-transparent group-open:px-0 group-open:text-ink [&::-webkit-details-marker]:hidden">
        {needsApproval ? "Request cancellation" : "Cancel programme"}
      </summary>
      <ActionForm action={cancelProgramme}>
        <input type="hidden" name="id" value={programmeId} />
        <TextAreaField
          label="Reason for cancelling"
          name="reason"
          required
          rows={2}
          maxLength={500}
          hint={needsApproval ? "Sent to the Primary PA or Lead PA. The programme stays as it is until they approve." : "Shown in the programme history and the audit log."}
        />
        <SubmitButton variant="danger">{needsApproval ? "Send for approval" : "Cancel programme"}</SubmitButton>
      </ActionForm>
    </details>
  );
}

/** Postponing takes the programme off the day, so it always needs a reason. */
export function PostponeProgrammeForm({ programmeId }: { programmeId: string }) {
  return (
    <details className="group w-full rounded-lg border border-line open:p-3 sm:w-auto [&:not([open])]:border-0">
      <summary className="inline-flex h-9 cursor-pointer list-none items-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-canvas group-open:mb-3 group-open:border-0 group-open:bg-transparent group-open:px-0 [&::-webkit-details-marker]:hidden">
        Mark postponed
      </summary>
      <ActionForm action={postponeProgramme}>
        <input type="hidden" name="id" value={programmeId} />
        <TextAreaField label="Reason for postponing" name="reason" required rows={2} maxLength={500} hint="Shown in the programme history and the audit log." />
        <SubmitButton variant="secondary">Postpone programme</SubmitButton>
      </ActionForm>
    </details>
  );
}

/** Approve or reject a pending change. Rejecting needs a note for the person who asked. */
export function DecideRequestForm({ requestId }: { requestId: string }) {
  return (
    <ActionForm action={decideChangeRequest}>
      <input type="hidden" name="id" value={requestId} />
      <TextAreaField label="Note" name="note" rows={2} maxLength={500} hint="Required when rejecting; sent to the person who asked." />
      <div className="flex flex-wrap gap-2">
        <SubmitButton name="decision" value="approve">
          Approve change
        </SubmitButton>
        <SubmitButton name="decision" value="reject" variant="secondary">
          Reject
        </SubmitButton>
      </div>
    </ActionForm>
  );
}
