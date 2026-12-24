// The MP / MLA and the term (REBUILD.md section 5). Pure. Dates are IST day keys "YYYY-MM-DD".

export const POSTS = ["MLA", "LS", "RS"] as const;
export type Post = (typeof POSTS)[number];

/** How messages address the member (DECISIONS.md 11): സാർ / Sir or മാഡം / Madam. */
export const HONORIFICS = ["sir", "madam"] as const;
export type Honorific = (typeof HONORIFICS)[number];
export const isHonorific = (v: unknown): v is Honorific => typeof v === "string" && (HONORIFICS as readonly string[]).includes(v);

/** Which house the post sits in: the app says "Member of Parliament" or "Member of Legislative Assembly". */
export const houseOf = (post: Post): "parliament" | "assembly" => (post === "MLA" ? "assembly" : "parliament");

/** Length of a term in years: MLA and Lok Sabha 5, Rajya Sabha 6. */
export const TERM_YEARS: Record<Post, number> = { MLA: 5, LS: 5, RS: 6 };

/** Delhi parts of the app (Kerala / Delhi icon, Delhi trips) are hidden for an MLA. */
export const showsDelhi = (post: Post) => post !== "MLA";

/** A Rajya Sabha MP has no constituency: the state is asked instead. */
export const asksState = (post: Post) => post === "RS";

export interface Span {
  years: number;
  months: number;
  days: number;
}

const KEY = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY = 86_400_000;

/** The day as a UTC midnight, or null when the key is not a real date. */
export function parseDay(key: string): number | null {
  const m = KEY.exec(key);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  const t = Date.UTC(y, mo, d);
  const back = new Date(t);
  return back.getUTCFullYear() === y && back.getUTCMonth() === mo && back.getUTCDate() === d ? t : null;
}

const keyOf = (t: number) => new Date(t).toISOString().slice(0, 10);

/** The same day some months later; a day the month does not have runs on into the next one. */
function addMonths(t: number, months: number) {
  const d = new Date(t);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + months, d.getUTCDate());
}

/** Suggested last day of the term: start + 5 or 6 years, minus one day. */
export function suggestTermEnd(post: Post, from: string): string | null {
  const t = parseDay(from);
  if (t === null) return null;
  return keyOf(addMonths(t, TERM_YEARS[post] * 12) - DAY);
}

/** Whole years, months and days from `start` up to `endExclusive`. */
function between(start: number, endExclusive: number): Span {
  let months = 0;
  while (addMonths(start, months + 1) <= endExclusive) months++;
  const days = Math.round((endExclusive - addMonths(start, months)) / DAY);
  return { years: Math.floor(months / 12), months: months % 12, days };
}

/** Length of a term from its first to its last day (both counted), or null if the dates do not make one. */
export function termSpan(from: string, to: string): Span | null {
  const a = parseDay(from);
  const b = parseDay(to);
  if (a === null || b === null || b <= a) return null;
  return between(a, b + DAY);
}

/** What is left from `today` to the last day (both counted), or null once the term is over. */
export function termLeft(to: string, today: string): Span | null {
  const a = parseDay(today);
  const b = parseDay(to);
  if (a === null || b === null || b < a) return null;
  return between(a, b + DAY);
}

export const isPost = (v: unknown): v is Post => typeof v === "string" && (POSTS as readonly string[]).includes(v);
