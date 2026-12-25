"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** A short message in the middle of the screen, over everything, until it is answered. Escape closes it. */
export function Popup({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Where a tap by mistake would change something, the harmless button has the focus first.
      d.querySelector<HTMLElement>("[data-first]")?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="popup" role="alertdialog" aria-label={label} onClose={(e) => e.target === e.currentTarget && onClose()}>
      {open ? children : null}
    </dialog>
  );
}
