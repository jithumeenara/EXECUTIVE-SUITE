// What a programme edit changed, kept in the audit entry so the history can say "from … to …" (pure).
// Description and notes may hold anything (phone numbers too): only the fact that they changed is kept.

export const CHANGE_FIELDS = ["title", "officialStart", "officialEnd", "venue", "executive", "description", "notes"] as const;
export type ChangeField = (typeof CHANGE_FIELDS)[number];
const SILENT: ChangeField[] = ["description", "notes"];
const MAX = 200;

export interface FieldChange {
  field: ChangeField;
  before: string | null;
  after: string | null;
}

type Values = { [K in ChangeField]: string | Date | null };

const text = (v: string | Date | null) => (v === null ? null : v instanceof Date ? v.toISOString() : v.slice(0, MAX));

export function fieldChanges(before: Values, after: Values): FieldChange[] {
  return CHANGE_FIELDS.filter((f) => text(before[f]) !== text(after[f])).map((field) =>
    SILENT.includes(field) ? { field, before: null, after: null } : { field, before: text(before[field]), after: text(after[field]) },
  );
}

/** The changes stored in an audit entry's data, keeping only well-formed ones. */
export function readChanges(data: unknown): FieldChange[] {
  const list = data && typeof data === "object" && "changes" in data ? (data as { changes: unknown }).changes : null;
  if (!Array.isArray(list)) return [];
  return list.flatMap((c): FieldChange[] => {
    if (!c || typeof c !== "object") return [];
    const { field, before, after } = c as Record<string, unknown>;
    const ok = (v: unknown): v is string | null => v === null || typeof v === "string";
    return CHANGE_FIELDS.includes(field as ChangeField) && ok(before) && ok(after) ? [{ field: field as ChangeField, before, after }] : [];
  });
}
