/** Digits for tel: and wa.me links: "+91 98470 12345" → "+919847012345". */
export const telDigits = (phone: string) => phone.replace(/[^\d+]/g, "");

/** Indian mobiles (and numbers typed with a country code) get a WhatsApp button too. */
export function whatsappDigits(phone: string): string | null {
  const d = telDigits(phone).replace(/^\+/, "");
  if (/^[6-9]\d{9}$/.test(d)) return `91${d}`;
  if (/^91[6-9]\d{9}$/.test(d)) return d;
  if (phone.trim().startsWith("+") && d.length >= 8 && d.length <= 15) return d;
  return null;
}
