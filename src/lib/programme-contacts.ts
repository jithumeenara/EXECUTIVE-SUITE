// People to call about a programme (organiser, venue contact, reception). Pure helpers shared by the
// form, the server action and the pages. Phones are sealed on the server (src/server/programme-contacts.ts).
import { z } from "zod";
import { phone } from "@/lib/forms";

/** At most this many contacts per programme. */
export const MAX_CONTACTS = 5;

export interface ContactInput {
  name: string;
  role: string | null;
  phone: string | null;
  /**
   * Edit form only: the saved contact this row came from, when its phone could not be decrypted
   * (shown empty). Left empty, the saved phone is kept instead of being wiped.
   */
  keepId?: string | null;
}

/** A contact as pages show it (phone already decrypted for someone allowed to see it). */
export interface ProgrammeContactView {
  id: string;
  name: string;
  role: string | null;
  phone: string | null;
  /** A phone is saved but could not be decrypted (wrong key or damaged value). */
  phoneUnreadable?: boolean;
}

type Part = "name" | "role" | "phone" | "keep";

/** Form field names for row i: "contact.0.name", "contact.0.role", "contact.0.phone". */
export const contactField = (i: number, part: Part) => `contact.${i}.${part}`;

// No control or invisible formatting characters (line breaks, bidi overrides) in names: they
// could fake extra lines in Telegram replies or reorder text on screen.
const plain = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .refine((v) => !/[\p{Cc}\p{Cf}]/u.test(v), "Use letters, numbers and punctuation only.");

const Row = z.object({
  name: plain(120),
  role: plain(60),
  phone,
  keep: z.string().regex(/^[0-9a-f-]{36}$/i).nullable(),
});

/**
 * Reads the contact rows of a form. Rows left empty are dropped; a phone without a name is an
 * error (so nobody ends up with a number they cannot place). Rows past MAX_CONTACTS are ignored.
 */
export function readContacts(formData: FormData): { contacts: ContactInput[] } | { fieldErrors: Record<string, string> } {
  const contacts: ContactInput[] = [];
  const fieldErrors: Record<string, string> = {};
  for (let i = 0; i < MAX_CONTACTS; i++) {
    const get = (part: Part) => {
      const v = formData.get(contactField(i, part));
      return typeof v === "string" ? v : "";
    };
    const raw = { name: get("name"), role: get("role"), phone: get("phone"), keep: get("keep") || null };
    if (!raw.name.trim() && !raw.role.trim() && !raw.phone.trim()) continue;
    const parsed = Row.safeParse(raw);
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        const part = String(issue.path[0] ?? "name") as Part;
        const key = contactField(i, part === "keep" ? "name" : part);
        fieldErrors[key] ??= issue.message;
      }
      continue;
    }
    if (!parsed.data.name) {
      fieldErrors[contactField(i, "name")] = "Give the contact's name.";
      continue;
    }
    contacts.push({ name: parsed.data.name, role: parsed.data.role || null, phone: parsed.data.phone, keepId: parsed.data.phone ? null : parsed.data.keep });
  }
  return Object.keys(fieldErrors).length > 0 ? { fieldErrors } : { contacts };
}

/** "tel:+919447000001" (spaces and dashes removed). */
export function telHref(phoneNumber: string): string {
  return `tel:${phoneNumber.replace(/[^\d+]/g, "")}`;
}

/**
 * WhatsApp chat link (wa.me, opens the app; nothing is sent until the person sends it).
 * Indian numbers without a country code get +91. Landlines (not a 10-digit mobile starting 6–9)
 * get no link. Returns null when the number cannot be a WhatsApp number.
 */
export function whatsAppHref(phoneNumber: string): string | null {
  const trimmed = phoneNumber.trim();
  let digits = trimmed.replace(/\D/g, "");
  if (trimmed.startsWith("+")) {
    if (digits.startsWith("91")) return /^91[6-9]\d{9}$/.test(digits) ? `https://wa.me/${digits}` : null;
    return digits.length >= 8 && digits.length <= 15 ? `https://wa.me/${digits}` : null;
  }
  if (digits.startsWith("0")) digits = digits.slice(1);
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  return /^[6-9]\d{9}$/.test(digits) ? `https://wa.me/91${digits}` : null;
}

/**
 * What changed, for the audit log: names and roles, and for phones only whether they were added,
 * changed or removed (never the number).
 */
export function describeContactChange(
  before: { name: string; role: string | null; phone: string | null }[],
  after: { name: string; role: string | null; phone: string | null }[],
): { changed: boolean; summary: string; rows: { name: string; role: string | null; phone: "added" | "changed" | "removed" | "same" | "none" }[] } {
  const phoneState = (was: string | null | undefined, now: string | null) =>
    was === now ? (now ? "same" : "none") : !was ? "added" : !now ? "removed" : "changed";
  const rows = after.map((c) => {
    const was = before.find((b) => b.name === c.name);
    return { name: c.name, role: c.role, phone: phoneState(was ? was.phone : null, c.phone) as "added" | "changed" | "removed" | "same" | "none" };
  });
  const removed = before.filter((b) => !after.some((c) => c.name === b.name)).map((b) => b.name);
  const changed =
    removed.length > 0 ||
    before.length !== after.length ||
    after.some((c, i) => before[i]?.name !== c.name || before[i]?.role !== c.role || before[i]?.phone !== c.phone);
  const parts = [
    ...rows.filter((r) => !before.some((b) => b.name === r.name)).map((r) => `added ${r.name}`),
    ...removed.map((n) => `removed ${n}`),
    ...rows.filter((r) => before.some((b) => b.name === r.name) && (r.phone === "changed" || r.phone === "added" || r.phone === "removed")).map((r) => `${r.name}: phone ${r.phone}`),
  ];
  return { changed, summary: changed ? `contacts ${parts.length > 0 ? parts.join(", ") : "updated"}` : "", rows };
}

/** "K. Menon (Organiser)". */
export function contactLabel(c: { name: string; role: string | null }): string {
  return c.role ? `${c.name} (${c.role})` : c.name;
}
