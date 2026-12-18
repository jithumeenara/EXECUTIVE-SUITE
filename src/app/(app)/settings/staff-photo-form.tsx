"use client";

import { useState } from "react";
import { Avatar } from "@/components/avatar";
import { ActionForm, LockForm, SubmitButton, TextField } from "@/components/form";
import { ConfirmSubmit } from "@/components/confirm-submit";
import { ATTACHMENT_MAX_BYTES } from "@/lib/attachment-rules";
import { useT } from "@/i18n/client";
import { removeStaffPhoto, uploadStaffPhoto } from "./actions";

/** Profile photo: upload (JPG/PNG/WebP, up to 5 MB, cropped to a square) or remove. The server checks again. */
export function StaffPhotoForm({ userId, name, photoVersion, own }: { userId: string; name: string; photoVersion: number | null; own: boolean }) {
  const t = useT().admin.photo;
  const [tooBig, setTooBig] = useState(false);
  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
      <Avatar userId={userId} name={name} photoVersion={photoVersion} size="lg" />
      <div className="min-w-0 flex-1 space-y-3">
        <ActionForm action={uploadStaffPhoto} resetOnSuccess>
          {!own && <input type="hidden" name="userId" value={userId} />}
          <TextField
            label={photoVersion ? t.change : t.add}
            name="photo"
            type="file"
            accept="image/jpeg,image/png,image/webp"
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
          <SubmitButton variant="secondary">{t.save}</SubmitButton>
        </ActionForm>
        {photoVersion && (
          <LockForm action={removeStaffPhoto}>
            {!own && <input type="hidden" name="userId" value={userId} />}
            <ConfirmSubmit message={t.confirmRemove} variant="secondary">
              {t.remove}
            </ConfirmSubmit>
          </LockForm>
        )}
      </div>
    </div>
  );
}
