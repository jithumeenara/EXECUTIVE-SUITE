"use client";

import { useEffect, useRef } from "react";

// "Save as PDF" is the browser's own print window: Malayalam letters are shaped by the browser,
// which PDF libraries do not do reliably. With `auto` (the PDF button on the list) the window opens
// once when the page has opened; the address is then cleaned, so Back or a reload does not print again.
export function PrintBar({ label, hint, auto }: { label: string; hint: string; auto: boolean }) {
  const done = useRef(false);
  useEffect(() => {
    if (!auto || done.current) return;
    done.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("print");
    window.history.replaceState(window.history.state, "", url);
    window.print();
  }, [auto]);
  return (
    <div className="rep-print rep-noprint">
      <button type="button" className="btn-big btn-pri" onClick={() => window.print()}>
        {label}
      </button>
      <p className="note">{hint}</p>
    </div>
  );
}
