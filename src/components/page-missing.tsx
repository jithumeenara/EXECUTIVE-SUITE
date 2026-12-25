"use client";

import Link from "next/link";
import { useT } from "@/i18n/client";

/** The address leads nowhere, or what it showed was removed; the bar and menu stay. */
export function PageMissing() {
  const t = useT();
  return (
    <div className="page-body">
      <h1 className="empty">{t.common.pageMissing}</h1>
      <Link href="/" className="btn-big btn-sec">
        {t.common.toToday}
      </Link>
    </div>
  );
}
