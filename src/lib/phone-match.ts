// Matching the phone number Telegram shares with the numbers stored for staff (pure, no database).
// Both sides become a full international number (digits only, country code first) before they are
// compared, so a number from another country never matches an Indian one by accident.
//
// - Telegram always shares the full international number (with or without "+"): taken as it is.
// - Stored numbers are typed by the office, usually without a country code: an Indian mobile
//   (10 digits starting 6–9, optionally with 0 or 91 in front) gets 91; a number typed with
//   "+" or "00" keeps its own country code; anything else (landlines, short numbers) never matches.

const MIN = 11;
const MAX = 15;
const indianMobile = /^[6-9]\d{9}$/;

/** The international digits of a number Telegram shared, or null when it cannot identify anyone. */
export function sharedKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let d = raw.replace(/\D/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.startsWith("0")) return null; // never a country code
  return d.length >= MIN && d.length <= MAX ? d : null;
}

/** The international digits of a number stored in the app, or null when it cannot be matched safely. */
export function storedKey(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const t = raw.trim();
  let d = t.replace(/\D/g, "");
  if (t.startsWith("+") || d.startsWith("00")) {
    if (d.startsWith("00")) d = d.slice(2);
    return d.length >= MIN && d.length <= MAX && !d.startsWith("0") ? d : null;
  }
  if (indianMobile.test(d)) return `91${d}`;
  if (d.length === 11 && d.startsWith("0") && indianMobile.test(d.slice(1))) return `91${d.slice(1)}`;
  if (d.length === 12 && d.startsWith("91") && indianMobile.test(d.slice(2))) return d;
  return null;
}

export interface PhoneOwner<K extends string = string> {
  kind: K;
  id: string;
  phone: string | null;
}

/** Everyone whose stored number is the shared one (0, 1 or more). */
export function ownersOf<K extends string>(shared: string, owners: PhoneOwner<K>[]): PhoneOwner<K>[] {
  const key = sharedKey(shared);
  if (!key) return [];
  return owners.filter((o) => storedKey(o.phone) === key);
}
