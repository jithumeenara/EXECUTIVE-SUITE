// Personal data (REBUILD.md 15a). Pure rules.

/** Months after which a finished programme's phone numbers are deleted; "" = never. */
export const PHONE_MONTHS = ["", "6", "12", "24", "36"] as const;
export const SUGGESTED_MONTHS = "12";

/** Programmes that ended before this moment lose their phone numbers. */
export function phonesBefore(now: Date, months: number): Date {
  const d = new Date(now);
  const day = d.getUTCDate();
  d.setUTCDate(1);
  d.setUTCMonth(d.getUTCMonth() - months);
  // 31 August less 6 months is the last day of February, not 3 March.
  d.setUTCDate(Math.min(day, new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()));
  return d;
}

export interface PersonalRow {
  where: "programme" | "invitedBy" | "pickup" | "person" | "officer" | "login" | "promise";
  name: string;
  phone: string | null;
  /** What it belongs to: the programme's title, the officer's office. */
  about: string | null;
  /** IST day, for a programme. */
  day: string | null;
  /** The page where it is put right. */
  href: string;
}

/** What was typed: a phone number (6 digits or more, nothing else) or a name (2 letters or more). */
export function lookFor(typed: string): { phone: string } | { name: string } | null {
  const v = typed.trim().replace(/\s+/g, " ");
  if (/^[+\d][\d\s()-]*$/.test(v)) {
    const digits = v.replace(/\D/g, "");
    return digits.length >= 6 ? { phone: digits.slice(-10) } : null;
  }
  return v.length >= 2 ? { name: v } : null;
}

export const samePhone = (stored: string | null, digits: string) => !!stored && stored.replace(/\D/g, "").endsWith(digits);
