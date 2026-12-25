"use client";

import { useState, type ReactNode } from "react";
import { FilePick, withFile } from "@/components/file-pick";
import { ActionForm, Field } from "@/components/form";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";
import type { ActionResult, ActionState } from "@/lib/action-result";

// One file, sent to a Server Action from a sheet: the member's photo, a work's document. The size
// limit (5 MB) and the type are checked again on the server from the file's bytes.

type Action = (state: ActionState, form: FormData) => Promise<ActionResult>;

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
  const t = useT();
  const [open, setOpen] = useState(false);
  // A new form each time the sheet opens, so an old answer is not shown again.
  const [round, setRound] = useState(0);
  // A file that was saved leaves the box, so it is not sent again and the next one can be chosen.
  const [saved, setSaved] = useState(0);
  const [send] = useState(() => async (state: ActionState, form: FormData) => {
    const r = await withFile(action)(state, form);
    if (r.ok) setSaved((n) => n + 1);
    return r;
  });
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
          <Field label={title} htmlFor="file" hint={hint}>
            <FilePick key={saved} prompt={t.filePick.choose} accept={accept} required describedBy="file-hint" />
          </Field>
        </ActionForm>
      </Sheet>
    </>
  );
}
