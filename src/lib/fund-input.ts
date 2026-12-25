// Small checks shared by the fund, work and stage forms (pure; server and tests).
import { parseRupees, type Paise } from "@/lib/fund-sums";

/** ₹1,000 crore (10¹² paise): anything above is a typing slip. */
export const MAX_PAISE = 10_000_000_000_00;

/** Text from a form: spaces folded, cut one past `max` so the caller can refuse it. */
export const cleanText = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "").slice(0, max + 1);

/** An amount field: empty → null, a sum → paise, anything else → "bad". */
export function amountOf(v: unknown): Paise | null | "bad" {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  const p = parseRupees(s);
  return p === null || p > MAX_PAISE ? "bad" : p;
}

/** A day key "YYYY-MM-DD" that is a real date in 2000–2100, else null (another year is a typing slip). */
export function dayOf(v: unknown): string | null {
  if (typeof v !== "string" || !/^(20\d\d|2100)-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v ? null : v;
}

/** Whole days 0–365 (a stage's alert days), else null. */
export function alertDaysOf(v: unknown): number | null {
  const s = typeof v === "string" ? v.trim() : "";
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n <= 365 ? n : null;
}

/** Days added to a hold: 1–365, else null. */
export function extraDaysOf(v: unknown): number | null {
  const s = typeof v === "string" ? v.trim().replace(/[൦-൯]/g, (c) => String(c.charCodeAt(0) - 0x0d66)) : "";
  if (!/^\d{1,3}$/.test(s)) return null;
  const n = Number(s);
  return n >= 1 && n <= 365 ? n : null;
}

/** An eSAKSHI work number: letters, digits and / - _ . only, up to 40. Empty → null. */
export function esakshiOf(v: unknown): string | null | "bad" {
  const s = typeof v === "string" ? v.trim() : "";
  if (!s) return null;
  return /^[A-Za-z0-9/_.-]{1,40}$/.test(s) ? s : "bad";
}

/** A database unique-index refusal, from Prisma or the pg driver adapter. */
export const isUnique = (err: unknown) => {
  const e = err as { code?: string; message?: string; meta?: { driverAdapterError?: { cause?: { kind?: string } } } };
  return e?.code === "P2002" || e?.meta?.driverAdapterError?.cause?.kind === "UniqueConstraintViolation" || /unique|23505/i.test(e?.message ?? "");
};

const inr = new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 });
/** An amount for an input field: "1,00,000", or "1,00,000.50" when there are paise; no ₹. */
export function amountForInput(p: number | bigint | null): string {
  if (p === null) return "";
  const n = Number(p);
  const whole = inr.format(Math.floor(n / 100));
  const paise = n % 100;
  return paise ? `${whole}.${String(paise).padStart(2, "0")}` : whole;
}
