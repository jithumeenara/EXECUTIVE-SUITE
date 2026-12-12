import "server-only";
import { prisma } from "@/lib/db";
import type { Locale } from "@/i18n";

// Staff categories (Driver, Gunman, PA…), kept by the Global Administrator in System configuration.
// Names are typed by the office: the Malayalam name is shown when മ is chosen and one was given.

export interface CategoryView {
  id: string;
  label: string;
  /** "Arms licence"; null: this category has no licence. */
  licence: string | null;
  drives: boolean;
}

type Row = { id: string; name: string; nameMl: string | null; licenceLabel: string | null; licenceLabelMl: string | null; drives: boolean };

export function categoryView(c: Row, locale: Locale): CategoryView {
  const ml = locale === "ml";
  return {
    id: c.id,
    label: (ml && c.nameMl) || c.name,
    licence: c.licenceLabel ? (ml && c.licenceLabelMl) || c.licenceLabel : null,
    drives: c.drives,
  };
}

/** Every category, driving ones first, then by name. */
export async function staffCategories(locale: Locale): Promise<CategoryView[]> {
  const rows = await prisma.staffCategory.findMany({ orderBy: [{ drives: "desc" }, { name: "asc" }] });
  return rows.map((r) => categoryView(r, locale));
}

export const CATEGORY_SELECT = { id: true, name: true, nameMl: true, licenceLabel: true, licenceLabelMl: true, drives: true } as const;
