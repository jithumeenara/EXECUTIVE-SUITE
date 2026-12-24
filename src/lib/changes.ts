// Pure: which fields of a record changed, as old and new values for the history.

/** Only the fields whose value changed, as before/after for the history. */
export function changes<T extends Record<string, unknown>>(was: T, now: T): { before: Partial<T>; after: Partial<T>; changed: (keyof T)[] } {
  const before: Partial<T> = {};
  const after: Partial<T> = {};
  const changed: (keyof T)[] = [];
  for (const k of Object.keys(now) as (keyof T)[]) {
    if (JSON.stringify(was[k] ?? null) !== JSON.stringify(now[k] ?? null)) {
      before[k] = was[k];
      after[k] = now[k];
      changed.push(k);
    }
  }
  return { before, after, changed };
}
