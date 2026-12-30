"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** The page's words change at this minute (a break is over): it is read again then, once. */
export function RefreshAt({ at }: { at: number }) {
  const router = useRouter();
  useEffect(() => {
    const ms = at - Date.now();
    if (ms <= 0) return;
    const timer = setTimeout(() => router.refresh(), ms + 1000);
    return () => clearTimeout(timer);
  }, [at, router]);
  return null;
}
