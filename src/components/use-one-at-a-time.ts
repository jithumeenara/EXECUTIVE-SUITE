"use client";

import { useRef, useTransition } from "react";

/**
 * For a button that asks the server outside a form: busy while it works, and locked from the first
 * tap, also in the moment before the button is drawn as busy (a double tap asks once).
 */
export function useOneAtATime(): [busy: boolean, run: (work: () => Promise<void>) => void] {
  const [busy, startTransition] = useTransition();
  const locked = useRef(false);
  const run = (work: () => Promise<void>) => {
    if (locked.current) return;
    locked.current = true;
    startTransition(() => work().finally(() => void (locked.current = false)));
  };
  return [busy, run];
}
