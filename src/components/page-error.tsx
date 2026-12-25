"use client";

import { useT } from "@/i18n/client";

/** A page that could not be opened: short words and "try again"; the bar and menu stay. */
export function PageError({ retry }: { retry: () => void }) {
  const t = useT();
  return (
    <div className="page-body" role="alert">
      <div className="empty">{t.common.pageFailed}</div>
      <button type="button" className="btn-big btn-sec" onClick={() => retry()}>
        {t.common.tryAgain}
      </button>
    </div>
  );
}
