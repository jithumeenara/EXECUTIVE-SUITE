"use client";

import { useState } from "react";
import { Sheet } from "@/components/ui/sheet";
import { useT } from "@/i18n/client";

/** The bottom sheet with the words of the "where now" sheet (phase 9 draws its icon). */
export function SheetDemo() {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-big btn-sec" onClick={() => setOpen(true)}>
        {t.parts.openSheet}
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} label={t.parts.sheetTitle}>
        <h2>{t.parts.sheetTitle}</h2>
        <p>{t.parts.sheetBody}</p>
        <button type="button" className="btn-big btn-pri" onClick={() => setOpen(false)}>
          {t.common.ok}
        </button>
      </Sheet>
    </>
  );
}
