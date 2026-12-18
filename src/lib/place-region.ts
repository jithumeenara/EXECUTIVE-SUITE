// A venue's country, state (or region) and district (or city) (pure). Read from Google's address parts
// when a place is fetched, and typed by hand otherwise; abroad the same three fields hold that
// country's region and city.

export interface Region {
  country: string | null;
  state: string | null;
  district: string | null;
}

const MAX = 80;

function clean(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = v.replace(/[\u0000-\u001f\u007f-\u009f​-‏‪-‮⁦-⁩﻿]/g, "").replace(/\s+/g, " ").trim();
  return t ? t.slice(0, MAX) : null;
}

/** From Places API (New) `addressComponents`: [{ longText, shortText, types }]. Anything else gives nulls. */
export function regionFrom(parts: unknown): Region {
  const list = Array.isArray(parts) ? parts : [];
  const of = (type: string) => {
    const p = list.find((x) => Array.isArray((x as { types?: unknown })?.types) && (x as { types: unknown[] }).types.includes(type)) as { longText?: unknown; shortText?: unknown } | undefined;
    return p ? { long: clean(p.longText), short: typeof p.shortText === "string" ? p.shortText : null } : null;
  };
  const country = of("country");
  const town = of("locality")?.long ?? of("postal_town")?.long ?? null;
  const l2 = of("administrative_area_level_2")?.long ?? null;
  const l3 = of("administrative_area_level_3")?.long ?? null;
  // In India Google names the district at level 3 (sometimes 2); elsewhere level 2 is the county.
  const district = country?.short === "IN" ? (l3 ?? l2 ?? town) : (l2 ?? town ?? l3);
  return { country: country?.long ?? null, state: of("administrative_area_level_1")?.long ?? null, district };
}

/** "Kollam, Kerala"; the country only when it is not India; a name said twice only once. */
export function placeLine(r: Region): string {
  const parts = [r.district, r.state, r.country && r.country.toLowerCase() !== "india" ? r.country : null].filter((x): x is string => Boolean(x && x.trim()));
  return parts.filter((p, i) => parts.findIndex((q) => q.toLowerCase() === p.toLowerCase()) === i).join(", ");
}
