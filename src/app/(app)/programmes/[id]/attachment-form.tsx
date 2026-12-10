"use client";

import { useState } from "react";
import { ActionForm, SubmitButton, TextField } from "@/components/form";
import { ATTACHMENT_ACCEPT, ATTACHMENT_MAX_BYTES } from "@/lib/attachment-rules";
import { uploadProgrammeAttachment } from "../actions";

/** Upload a notice, letter, photo or PDF. The size check here is only for convenience; the server checks again. */
export function AttachmentForm({ programmeId }: { programmeId: string }) {
  const [tooBig, setTooBig] = useState(false);
  return (
    <ActionForm action={uploadProgrammeAttachment} resetOnSuccess>
      <input type="hidden" name="programmeId" value={programmeId} />
      <TextField
        label="Add a file"
        name="file"
        type="file"
        accept={ATTACHMENT_ACCEPT}
        required
        hint="Notice, letter, photo or PDF. Up to 5 MB. Photos are cleaned of location data."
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
          That file is larger than 5 MB. Choose a smaller file or a lower-resolution photo.
        </p>
      )}
      <SubmitButton variant="secondary">Attach file</SubmitButton>
    </ActionForm>
  );
}
