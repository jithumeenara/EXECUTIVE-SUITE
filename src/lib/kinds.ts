// The types of a programme (owner, 25 Dec 2026): the office's own list in "programme_kinds". Pure.
// The five the app came with have a word in both languages until somebody renames them; "private"
// is always there, because it hides the programme.
import type { Dictionary } from "@/i18n/dictionaries/en";

export interface KindRow {
  code: string;
  /** Null: the app's own word. */
  name: string | null;
  active: boolean;
}
export const PRIVATE = "private";
export const KIND_NAME_MAX = 40;
/** What the form sends when a new type is typed there. */
export const NEW_KIND = "new";

/** The words with the office's own type names put in: every page and export reads `t.prog.kinds`. */
export function withKinds(t: Dictionary, rows: readonly KindRow[]): Dictionary {
  const own = rows.filter((r) => r.name !== null).map((r) => [r.code, r.name!]);
  return own.length ? { ...t, prog: { ...t.prog, kinds: { ...t.prog.kinds, ...Object.fromEntries(own) } } } : t;
}

/** The name of a type; one that is not known is not shown as a code. */
export const kindName = (t: Dictionary, code: string): string => (Object.hasOwn(t.prog.kinds, code) ? (t.prog.kinds as Record<string, string>)[code] : "–");

/** The types to choose from, and the one a programme already has although it was taken off. */
export const toChoose = (rows: readonly KindRow[], now?: string): string[] => rows.filter((r) => r.active || r.code === now).map((r) => r.code);

const same = (a: string, b: string) => a.toLocaleLowerCase() === b.toLocaleLowerCase();
/** The type of that name, in either language for the app's own words. */
export const kindOfName = <T extends KindRow>(rows: readonly T[], name: string, dictionaries: readonly Dictionary[]): T | undefined =>
  rows.find((r) => (r.name !== null ? same(r.name, name) : dictionaries.some((t) => same((t.prog.kinds as Record<string, string>)[r.code] ?? "", name))));
