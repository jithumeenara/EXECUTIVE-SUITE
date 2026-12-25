"use client";

import { useState, type ReactNode } from "react";
import { ActionForm, Field, useInvalid } from "@/components/form";
import { Sheet } from "@/components/ui/sheet";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { ATTACHMENT_MAX_BYTES } from "@/lib/attachment-rules";
import { shouldShrink, shrinkPhoto } from "@/lib/shrink-photo";

// One file, sent to a Server Action from a sheet: the member's photo, a work's document. The size
// limit (5 MB) and the type are checked again on the server from the file's bytes.

type Action = (state: ActionState, form: FormData) => Promise<ActionResult>;

function FileField({ accept, hint, label }: { accept: string; hint: string; label: string }) {
  const bad = useInvalid("file");
  return (
    <Field label={label} htmlFor="file" hint={hint}>
      <input id="file" name="file" type="file" className="input input-file" accept={accept} required aria-invalid={bad || undefined} aria-describedby="file-hint" />
    </Field>
  );
}

export function UploadSheet({
  action,
  values,
  accept,
  title,
  hint,
  submit,
  working,
  close,
  opener,
  openerClass,
}: {
  action: Action;
  values: Record<string, string>;
  accept: string;
  title: string;
  hint: string;
  submit: string;
  working: string;
  close: string;
  opener: ReactNode;
  openerClass: string;
}) {
  const [open, setOpen] = useState(false);
  // A new form each time the sheet opens, so an old answer is not shown again.
  const [round, setRound] = useState(0);
  // Too big is said here, before sending: past the server's body limit there would be no answer.
  const send: Action = async (state, form) => {
    let f = form.get("file");
    // A big phone photo (or HEIC) is made smaller here; when that is not possible the original goes
    // on and the check below and the server answer plainly.
    if (f instanceof File && shouldShrink(f.type, f.size, ATTACHMENT_MAX_BYTES)) {
      const small = await shrinkPhoto(f);
      if (small) {
        form.set("file", small);
        f = small;
      }
    }
    if (f instanceof File && f.size > ATTACHMENT_MAX_BYTES) return refuse("fileTooBig", ["file"]);
    return action(state, form);
  };
  return (
    <>
      <button
        type="button"
        className={openerClass}
        onClick={() => {
          setRound((n) => n + 1);
          setOpen(true);
        }}
      >
        {opener}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={title}>
        <h2 className="sheet-title">{title}</h2>
        <ActionForm
          key={round}
          action={send}
          submit={submit}
          working={working}
          keep
          secondary={
            <button type="button" className="btn-big btn-sec" onClick={() => setOpen(false)}>
              {close}
            </button>
          }
        >
          {Object.entries(values).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <FileField accept={accept} hint={hint} label={title} />
        </ActionForm>
      </Sheet>
    </>
  );
}
