// The one Reports page (REBUILD.md sections 3 and 14): which report, which period, which day.
// Pure. Everything that arrives in an address is checked here, by the page (leniently: a bad value
// falls back to the usual one) and by the download route (strictly: a bad value is refused).
import { z } from "zod";
import { fyEnd, fyLabel, fyOf, fyStart } from "@/lib/fund-sums";
import { addDaysKey, parseDateKey } from "@/lib/time";

export const REPORTS = ["day", "programmes", "ontime", "funds", "answers"] as const;
export type ReportKind = (typeof REPORTS)[number];
export const PERIODS = ["month", "year", "term"] as const;
export type PeriodKind = (typeof PERIODS)[number];

const MIN_DAY = "2000-01-01";
const MAX_DAY = "2100-12-31";

const dayKey = z
  .string()
  .refine((v) => parseDateKey(v) !== null && v >= MIN_DAY && v <= MAX_DAY);
const FIELDS = {
  r: z.enum(REPORTS),
  p: z.enum(PERIODS),
  at: dayKey,
  d: dayKey,
  print: z.literal("1"),
} as const;

export interface ReportQuery {
  /** Which report to show in full; none = the list. */
  r: ReportKind | null;
  p: PeriodKind;
  /** A day inside the month or year asked for. */
  at: string;
  /** The day of the day sheet. */
  d: string;
  /** Open the print dialog at once (the PDF button). */
  print: boolean;
}

type Raw = Record<string, string | string[] | undefined> | URLSearchParams;
const first = (raw: Raw, key: string): string | undefined => {
  if (raw instanceof URLSearchParams) return raw.get(key) ?? undefined;
  const v = raw[key];
  return Array.isArray(v) ? v[0] : v;
};

/**
 * Reads the address. With `strict` any wrong value gives `null`; otherwise a wrong value is
 * dropped and the usual one is used (month, today).
 */
export function readReportQuery(raw: Raw, today: string, strict: false): ReportQuery;
export function readReportQuery(raw: Raw, today: string, strict: true): ReportQuery | null;
export function readReportQuery(raw: Raw, today: string, strict: boolean): ReportQuery | null {
  const out: ReportQuery = { r: null, p: "month", at: today, d: today, print: false };
  for (const key of ["r", "p", "at", "d", "print"] as const) {
    const v = first(raw, key);
    if (v === undefined || v === "") continue;
    const parsed = FIELDS[key].safeParse(v);
    if (!parsed.success) {
      if (strict) return null;
      continue;
    }
    if (key === "print") out.print = true;
    else (out as unknown as Record<string, unknown>)[key] = parsed.data;
  }
  return out;
}

export interface Period {
  kind: PeriodKind;
  /** First and last day, inclusive (IST day keys). */
  from: string;
  to: string;
  /** The financial year the fund figures are worked out for. */
  fy: number;
}

const firstOfMonth = (day: string) => `${day.slice(0, 7)}-01`;
const lastOfMonth = (day: string) => {
  const [y, m] = day.split("-").map(Number);
  return addDaysKey(m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`, -1);
};

/** The days of a period. "term" has none without a term. */
export function periodOf(kind: PeriodKind, at: string, today: string, term: { from: string; to: string } | null): Period | null {
  if (kind === "month") return { kind, from: firstOfMonth(at), to: lastOfMonth(at), fy: fyOf(at) };
  if (kind === "year") {
    const fy = fyOf(at);
    return { kind, from: fyStart(fy), to: fyEnd(fy), fy };
  }
  if (!term) return null;
  // The category amounts that count by year are shown for the year the term has reached.
  const reached = today < term.from ? term.from : today > term.to ? term.to : today;
  return { kind, from: term.from, to: term.to, fy: fyOf(reached) };
}

/** `at` for the month or year before (-1) or after (+1); the term has no neighbours. */
export function shiftAt(kind: PeriodKind, at: string, step: -1 | 1): string | null {
  if (kind === "term") return null;
  if (kind === "month") return firstOfMonth(addDaysKey(step < 0 ? firstOfMonth(at) : lastOfMonth(at), step));
  return fyStart(fyOf(at) + step);
}

/** "December 2026" / "2026-27" / "from – to" names are put together by the page with its words. */
export const yearName = (p: Period) => fyLabel(p.fy);

/** The address of the page or of a download for a query (only what differs from the usual). */
export function reportHref(base: "/reports" | "/api/reports", q: Partial<ReportQuery> & { p?: PeriodKind }, today: string): string {
  const u = new URLSearchParams();
  if (q.r) u.set("r", q.r);
  if (q.p && q.p !== "month") u.set("p", q.p);
  if (q.at && q.at !== today) u.set("at", q.at);
  if (q.d && q.d !== today) u.set("d", q.d);
  if (q.print) u.set("print", "1");
  const s = u.toString();
  return s ? `${base}?${s}` : base;
}
