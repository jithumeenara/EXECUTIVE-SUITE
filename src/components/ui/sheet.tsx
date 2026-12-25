"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Bottom sheet on a native <dialog>: focus stays inside, Escape and a tap on the dim area close
 * it, and the page behind cannot be used meanwhile. It slides up once (not with Reduce motion).
 */
export function Sheet({ open, onClose, label, children }: { open: boolean; onClose: () => void; label: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      // Where a tap by mistake would lose something, the harmless button has the focus first.
      d.querySelector<HTMLElement>("[data-first]")?.focus();
    }
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="sheet"
      aria-label={label}
      onClose={(e) => e.target === e.currentTarget && onClose()}
      onClick={(e) => {
        // Only a tap outside the sheet's box (on the dim area) closes it, not one on its padding.
        if (e.target !== e.currentTarget) return;
        const r = e.currentTarget.getBoundingClientRect();
        if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) onClose();
      }}
    >
      {children}
    </dialog>
  );
}
