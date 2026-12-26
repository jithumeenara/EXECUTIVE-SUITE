// A phone number typed inside a sentence ("call Raju 98765 43210") must not reach the history or
// Telegram, where numbers never go. Pure. An Indian mobile or landline, or any number written with its
// country code, however it is spaced and also when it touches a word. Ids (UUIDs) are left as they are.

const GAP = String.raw`[\s.()\-–]{0,3}`;
const ID = String.raw`[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}`;
const MOBILE = String.raw`(?<![\d+])(?:(?:\+|0)?91${GAP}|0)?(?:[6-9]\d{4}${GAP}\d{5}|[6-9]\d{2}${GAP}\d{3}${GAP}\d{4}|[6-9]\d{3}${GAP}\d{3}${GAP}\d{3})(?!\d)`;
const LANDLINE = String.raw`(?<!\d)0[1-9]\d{1,3}[\s\-–]{1,3}\d{6,8}(?!\d)`;
const ABROAD = String.raw`(?<!\d)\+\d(?:${GAP}\d){8,13}(?!\d)`;
const RULES = [MOBILE, LANDLINE, ABROAD].map((r) => new RegExp(`(${ID})|${r}`, "gi"));

/** All but the last two digits go, so that one can still tell which number was meant. */
export const maskPhones = (text: string): string => RULES.reduce((t, r) => t.replace(r, (m: string, id?: string) => id ?? `••••${m.replace(/\D/g, "").slice(-2)}`), text);

/** The same for every text inside a value that is written to the history. */
export function maskDeep<T>(v: T): T {
  if (typeof v === "string") return maskPhones(v) as T;
  if (Array.isArray(v)) return v.map(maskDeep) as T;
  if (v && typeof v === "object" && Object.getPrototypeOf(v) === Object.prototype) return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maskDeep(x)])) as T;
  return v;
}
