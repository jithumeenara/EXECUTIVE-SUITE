"use client";

import type { ReactNode } from "react";
import { CalendarClock, ChevronDown, CircleX } from "lucide-react";
import { useT } from "@/i18n/client";
import { cn } from "@/components/ui";
import { ActionForm, SubmitButton, TextAreaField } from "@/components/form";
import { activateProgramme, cancelProgramme, decideChangeRequest, postponeProgramme } from "../actions";

/** One choice in the "Change status" popup that asks for a reason first: the row opens to its form. */
function ReasonRow({ label, icon, danger, children }: { label: string; icon: ReactNode; danger?: boolean; children: ReactNode }) {
  return (
    <details className="group/row rounded-xl border border-line open:pb-4">
      <summary className={cn("flex min-h-11 cursor-pointer list-none items-center gap-3 px-4 text-sm font-semibold pointer-coarse:min-h-[44px] [&::-webkit-details-marker]:hidden", danger && "text-brand-700")}>
        <span className="[&>svg]:size-4">{icon}</span>
        <span className="min-w-0 flex-1">{label}</span>
        <ChevronDown className="size-4 shrink-0 text-muted transition-transform duration-150 ease-out group-open/row:rotate-180 motion-reduce:transition-none" aria-hidden="true" />
      </summary>
      <div className="px-4 pt-2">{children}</div>
    </details>
  );
}

/**
 * Cancelling always needs a reason. For a confirmed programme, a PA who is not the Primary PA
 * sends the cancellation for approval instead of cancelling directly.
 */
export function CancelProgrammeForm({ programmeId, needsApproval }: { programmeId: string; needsApproval: boolean }) {
  const t = useT().programmeStatus;
  return (
    <ReasonRow label={needsApproval ? t.askCancel : t.mark.CANCELLED} icon={<CircleX aria-hidden="true" />} danger>
      <ActionForm action={cancelProgramme}>
        <input type="hidden" name="id" value={programmeId} />
        <TextAreaField label={t.cancelWhy} name="reason" required rows={2} maxLength={500} hint={needsApproval ? t.sendHint : t.historyHint} />
        <SubmitButton variant="danger">{needsApproval ? t.send : t.mark.CANCELLED}</SubmitButton>
      </ActionForm>
    </ReasonRow>
  );
}

/** Postponing takes the programme off the day, so it always needs a reason. */
export function PostponeProgrammeForm({ programmeId }: { programmeId: string }) {
  const t = useT().programmeStatus;
  return (
    <ReasonRow label={t.mark.POSTPONED} icon={<CalendarClock aria-hidden="true" />}>
      <ActionForm action={postponeProgramme}>
        <input type="hidden" name="id" value={programmeId} />
        <TextAreaField label={t.postponeWhy} name="reason" required rows={2} maxLength={500} hint={t.historyHint} />
        <SubmitButton variant="secondary">{t.postpone}</SubmitButton>
      </ActionForm>
    </ReasonRow>
  );
}

/**
 * Back on the schedule (from a draft, cancelled or postponed) when the time now clashes with the
 * day's plan: the same "Save anyway" and reason as saving the programme (the server checks again).
 */
export function ActivateProgrammeForm({ programmeId, to, label, clashes }: { programmeId: string; to: "PLANNED" | "CONFIRMED"; label: string; clashes: string[] }) {
  return (
    <details className="group w-full rounded-lg border border-line open:p-3 sm:w-auto [&:not([open])]:border-0">
      <summary className="inline-flex h-9 cursor-pointer list-none items-center rounded-lg border border-line-strong bg-surface px-3 text-sm font-semibold text-ink hover:bg-canvas group-open:mb-3 group-open:border-0 group-open:bg-transparent group-open:px-0 [&::-webkit-details-marker]:hidden">
        {label}
      </summary>
      <ActionForm action={activateProgramme}>
        <input type="hidden" name="id" value={programmeId} />
        <input type="hidden" name="to" value={to} />
        <p className="text-sm font-semibold text-brand-700">This time clashes with the day&apos;s plan: {clashes[0]}</p>
        <label className="flex items-start gap-2 text-sm font-semibold">
          <input type="checkbox" name="conflictAck" className="mt-0.5 size-4 accent-fill" />
          Save anyway: the time is fixed by the organisers or the clash is intended.
        </label>
        <TextAreaField label="Reason" name="conflictReason" rows={2} maxLength={300} hint="Kept in the audit log." />
        <SubmitButton variant="secondary">{label}</SubmitButton>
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
