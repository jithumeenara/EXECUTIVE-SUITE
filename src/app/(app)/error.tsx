"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Alert, buttonClass } from "@/components/ui";
import { fmt } from "@/i18n";
import { useT } from "@/i18n/client";

// Friendly message for unexpected errors. Details stay in the server log.
// The words come from the app layout's language provider (this boundary sits inside it);
// if a provider were missing, useT gives English.
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const t = useT().errors;
  useEffect(() => {
    console.error(error);
  }, [error]);
  const permission = /permission|session has ended|no longer exists|cannot/i.test(error.message);
  return (
    <div className="mx-auto max-w-lg space-y-4 py-10">
      <Alert tone="danger" title={permission ? t.notAllowed : t.wrong}>
        {permission ? error.message : t.tryLater}
        {error.digest && <span className="mt-1 block text-xs opacity-80">{fmt(t.reference, { digest: error.digest })}</span>}
      </Alert>
      <div className="flex gap-2">
        <button type="button" onClick={reset} className={buttonClass("primary")}>
          {t.tryAgain}
        </button>
        <Link href="/" className={buttonClass("secondary")}>
          {t.dashboard}
        </Link>
      </div>
    </div>
  );
}
