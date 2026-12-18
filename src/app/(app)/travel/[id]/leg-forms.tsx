"use client";

import { useState } from "react";
import { Clock, Paperclip } from "lucide-react";
import { ActionForm, QuickActionForm, SubmitButton, TextAreaField, TextField } from "@/components/form";
import { DialogButton } from "@/components/dialog";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { buttonClass } from "@/components/ui";
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_BYTES } from "@/lib/attachment-rules";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";
import { deleteTicket, saveLegArrived, saveLegDelay, uploadTicket } from "../leg-actions";

/** "Running late": how many minutes late the leg is in all. The form carries the number it showed. */
export function LegDelayButton({ id, minutes }: { id: string; minutes: number }) {
  const t = useT().trip.legs;
  return (
    <DialogButton label={<><Clock className="size-4" aria-hidden="true" /> {t.running}</>} title={t.runningTitle} variant="secondary" size="sm">
      <ActionForm action={saveLegDelay} closeOnSuccess className="space-y-4">
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="was" value={minutes} />
        <TextField label={t.minutes} name="minutes" type="number" inputMode="numeric" min={0} max={2880} step={1} defaultValue={minutes} required hint={t.minutesHint} />
        <TextAreaField label={t.why} name="note" rows={2} maxLength={200} />
        <SubmitButton>{t.save}</SubmitButton>
      </ActionForm>
    </DialogButton>
  );
}

/** One tap: the leg arrived now. "Now" never replaces a time already recorded (server). */
export function LegArrivedButton({ id }: { id: string }) {
  const t = useT().trip.legs;
  return (
    <QuickActionForm action={saveLegArrived} className="flex flex-wrap items-center">
      <input type="hidden" name="id" value={id} />
      <button type="submit" className={buttonClass("primary", "sm")}>
        {t.nowArrived}
      </button>
    </QuickActionForm>
  );
}

/** Add a ticket (photo or PDF). The size check here only saves a wait; the server checks again. */
export function TicketForm({ segmentId }: { segmentId: string }) {
  const t = useT().trip.legs;
  const [tooBig, setTooBig] = useState(false);
  return (
    <DialogButton label={<><Paperclip className="size-4" aria-hidden="true" /> {t.addTicket}</>} title={t.addTicket} variant="secondary" size="sm">
      <ActionForm action={uploadTicket} closeOnSuccess resetOnSuccess className="space-y-4">
        <input type="hidden" name="segmentId" value={segmentId} />
        <TextField
          label={t.ticketFile}
          name="file"
          type="file"
          accept={ATTACHMENT_ACCEPT}
          required
          className="[&_input]:h-auto [&_input]:py-2 [&_input]:file:mr-3 [&_input]:file:rounded-md [&_input]:file:border-0 [&_input]:file:bg-brand-50 [&_input]:file:px-3 [&_input]:file:py-1.5 [&_input]:file:font-semibold [&_input]:file:text-brand-700"
          onChange={(e) => {
            const f = e.currentTarget.files?.[0];
            const big = Boolean(f && f.size > ATTACHMENT_MAX_BYTES);
            setTooBig(big);
            if (big) e.currentTarget.value = "";
          }}
        />
        {tooBig && (
          <p role="alert" className="text-sm font-medium text-brand-700">
            {t.tooBig}
          </p>
        )}
        <SubmitButton>{t.upload}</SubmitButton>
      </ActionForm>
    </DialogButton>
  );
}

export function TicketRemove({ id, name }: { id: string; name: string }) {
  const t = useT().trip.legs;
  return (
    <QuickActionForm action={deleteTicket}>
      <input type="hidden" name="id" value={id} />
      <ConfirmSubmit message={fmt(t.removeTicketAsk, { name })} variant="secondary">
        {t.removeTicket}
      </ConfirmSubmit>
    </QuickActionForm>
  );
}
