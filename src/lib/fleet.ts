// Driver and vehicle document expiry (licence, insurance, fitness, PUC, permit). Pure, unit-tested.
// Dates are calendar dates stored at 00:00 UTC (@db.Date); compare them as "YYYY-MM-DD" keys.

export const EXPIRY_WARN_DAYS = 30;

export type ExpiryState = "expired" | "soon" | "ok" | "none";

export const VEHICLE_DOCUMENTS = [
  { field: "insuranceExpiry", label: "Insurance" },
  { field: "fitnessExpiry", label: "Fitness certificate" },
  { field: "pucExpiry", label: "PUC (pollution)" },
  { field: "permitExpiry", label: "Permit" },
] as const;

export type VehicleDocField = (typeof VEHICLE_DOCUMENTS)[number]["field"];

const keyOf = (d: Date) => d.toISOString().slice(0, 10);
const dayNumber = (key: string) => Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))) / 86_400_000;

export function daysUntil(date: Date, todayKey: string): number {
  return dayNumber(keyOf(date)) - dayNumber(todayKey);
}

/** Expired = the date has passed (valid up to and including the date). Soon = within 30 days. */
export function expiryState(date: Date | null | undefined, todayKey: string): ExpiryState {
  if (!date) return "none";
  const days = daysUntil(date, todayKey);
  if (days < 0) return "expired";
  if (days <= EXPIRY_WARN_DAYS) return "soon";
  return "ok";
}

export interface ExpiringDocument {
  owner: string;
  document: string;
  date: Date;
  days: number;
  state: "expired" | "soon";
  href: string;
}

/** Documents that have expired or expire within 30 days, soonest first. Inactive entries are skipped. */
export function expiringDocuments(
  drivers: { id: string; name: string; active: boolean; licenceExpiry: Date | null; licence?: string | null }[],
  vehicles: ({ id: string; registration: string; active: boolean } & Record<VehicleDocField, Date | null>)[],
  todayKey: string,
): ExpiringDocument[] {
  const out: ExpiringDocument[] = [];
  const add = (owner: string, document: string, date: Date | null, href: string) => {
    const state = expiryState(date, todayKey);
    if (date && (state === "expired" || state === "soon")) out.push({ owner, document, date, days: daysUntil(date, todayKey), state, href });
  };
  for (const d of drivers) if (d.active) add(d.name, d.licence ?? "Licence", d.licenceExpiry, `/settings/staff/${d.id}`);
  for (const v of vehicles) if (v.active) for (const doc of VEHICLE_DOCUMENTS) add(v.registration, doc.label, v[doc.field], `/travel/fleet/vehicles/${v.id}`);
  return out.sort((a, b) => a.days - b.days);
}

/** "KL-01-ab 1234" → "KL 01 AB 1234": upper case, single spaces, so duplicates are caught. */
export function normaliseRegistration(value: string): string {
  return value
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, " ")
    .trim()
    .replace(/^([A-Z]{2})\s?(\d{1,2})\s?([A-Z]{0,3})\s?(\d{1,4})$/, (_, st, rto, series, num) => [st, rto, series, num].filter(Boolean).join(" "));
}
