"use client";

import { useState } from "react";
import { ActionForm, SubmitButton, TextField } from "@/components/form";
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_BYTES } from "@/lib/attachment-rules";
import { useT } from "@/i18n/client";
import { uploadProgrammeAttachment } from "../actions";

/** Upload a notice, letter, photo or PDF. The size check here is only for convenience; the server checks again. */
export function AttachmentForm({ programmeId }: { programmeId: string }) {
  const t = useT().programmes.attachment;
  const [tooBig, setTooBig] = useState(false);
  return (
    <ActionForm action={uploadProgrammeAttachment} resetOnSuccess>
      <input type="hidden" name="programmeId" value={programmeId} />
      <TextField
        label={t.add}
        name="file"
        type="file"
        accept={ATTACHMENT_ACCEPT}
        required
        hint={t.hint}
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
      <SubmitButton variant="secondary">{t.attach}</SubmitButton>
    </ActionForm>
  );
}
