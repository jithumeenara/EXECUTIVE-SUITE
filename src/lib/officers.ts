// The officers of one stage of a work (owner, 26 Dec 2026): one or more, in the order chosen. Pure.

export const OFFICERS_MAX = 10;

/** What a move's own officers are read with: the list, and the one officer an older move had. */
export const MOVE_OFFICERS = {
  officer: { select: { id: true, name: true } },
  officers: { orderBy: { position: "asc" }, select: { officer: { select: { id: true, name: true } } } },
} as const;

export const officersOf = <O>(m: { officer: O | null; officers: { officer: O }[] }): O[] => (m.officers.length ? m.officers.map((x) => x.officer) : m.officer ? [m.officer] : []);

/** One line for all of them, as every list and message shows it. */
export const officerNames = (m: { officer: { name: string } | null; officers: { officer: { name: string } }[] }): string | null =>
  officersOf(m)
    .map((o) => o.name)
    .join(", ") || null;

export interface OfficerPicks {
  ids: string[];
  fresh: { name: string; designation: string; phone: string }[];
}

/** The ticked officers and the new ones typed in a form (src/components/officers-field.tsx). */
export function officerPicks(form: FormData): OfficerPicks {
  const all = (k: string) => form.getAll(k).map((v) => (typeof v === "string" ? v.trim() : ""));
  const [names, posts, phones] = [all("newOfficerName"), all("newOfficerPost"), all("newOfficerPhone")];
  const rows = names.map((name, i) => ({ name, designation: posts[i] ?? "", phone: phones[i] ?? "" }));
  return { ids: [...new Set(all("officerId").filter(Boolean))], fresh: rows.filter((r) => r.name || r.designation || r.phone) };
}
