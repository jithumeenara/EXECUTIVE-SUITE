"use client";

import { useState, type ReactNode } from "react";
import { Icon } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";

/** Delete, asked again in a sheet. */
export function DeleteAsk({ open: openWord, title, hint, children }: { open: string; title: string; hint: string; children: (close: ReactNode) => ReactNode }) {
  const w = useT().people;
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="prog-delete press" onClick={() => setOpen(true)}>
        <Icon name="remove" /> {openWord}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={openWord}>
        <h2 className="sheet-title">{title}</h2>
        <p className="note">{hint}</p>
        {children(
          <button type="button" className="btn-big btn-sec" data-first onClick={() => setOpen(false)}>
            {w.keep}
          </button>,
        )}
      </Sheet>
    </>
  );
}
