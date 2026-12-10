"use client";

import { useEffect } from "react";
import Link from "next/link";
import { Alert, buttonClass } from "@/components/ui";

// Friendly message for unexpected errors. Details stay in the server log.
export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const permission = /permission|session has ended|no longer exists|cannot/i.test(error.message);
  return (
    <div className="mx-auto max-w-lg space-y-4 py-10">
      <Alert tone="danger" title={permission ? "Action not allowed" : "Something went wrong"}>
        {permission ? error.message : "Please try again. If it keeps happening, tell your administrator."}
        {error.digest && <span className="mt-1 block text-xs opacity-80">Reference: {error.digest}</span>}
      </Alert>
      <div className="flex gap-2">
        <button type="button" onClick={reset} className={buttonClass("primary")}>
          Try again
        </button>
        <Link href="/" className={buttonClass("secondary")}>
          Go to dashboard
        </Link>
      </div>
    </div>
  );
}
