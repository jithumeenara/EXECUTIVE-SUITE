/** Digits for tel: and wa.me links: "+91 98470 12345" → "+919847012345". */
export const telDigits = (phone: string) => phone.replace(/[^\d+]/g, "");
