// Checks the member form (Settings → Member and term). Pure; the Server Action uses it.
import type { Dictionary } from "@/i18n/dictionaries/en";
import { ownHonorific } from "@/lib/honorific";
import { cleanPersonName } from "@/lib/people";
import { HONORIFICS, POSTS, parseDay, termSpan, type Honorific, type Post } from "@/lib/term";

type Say = keyof Dictionary["refusals"];

export interface MemberValue {
  name: string;
  post: Post;
  honorific: Honorific;
  designation: string | null;
  seat: string;
  from: string;
  to: string;
}

export type MemberCheck = { ok: true; value: MemberValue } | { ok: false; say: Say; fields: (keyof MemberValue | "honorificMl")[] };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().replace(/\s+/g, " ").slice(0, max) : "");

/** A term is at most 7 years (Rajya Sabha is 6; a little room for a by-election date). */
export const MAX_TERM_YEARS = 7;

export function checkMember(input: Record<string, unknown>): MemberCheck {
  const name = cleanPersonName(input.name).slice(0, 120).trim();
  if (!name) return { ok: false, say: "nameMissing", fields: ["name"] };
  const post = input.post;
  if (typeof post !== "string" || !(POSTS as readonly string[]).includes(post)) return { ok: false, say: "invalid", fields: ["post"] };
  const own = input.honorific === "own" ? ownHonorific(text(input.honorificMl, 60), text(input.honorificEn, 60)) : null;
  if (input.honorific === "own" && !own) return { ok: false, say: "honorificWord", fields: ["honorificMl"] };
  // The office's own word comes from its two fields, never as a whole.
  const honorific = own ?? HONORIFICS.find((h) => h === input.honorific);
  if (!honorific) return { ok: false, say: "invalid", fields: ["honorific"] };
  const seat = text(input.seat, 120);
  if (!seat) return { ok: false, say: "seatMissing", fields: ["seat"] };
  const from = text(input.from, 10);
  const to = text(input.to, 10);
  if (parseDay(from) === null) return { ok: false, say: "datesMissing", fields: ["from"] };
  if (parseDay(to) === null) return { ok: false, say: "datesMissing", fields: ["to"] };
  const span = termSpan(from, to);
  if (!span) return { ok: false, say: "datesOrder", fields: ["to"] };
  if (span.years > MAX_TERM_YEARS || (span.years === MAX_TERM_YEARS && (span.months > 0 || span.days > 0))) return { ok: false, say: "termTooLong", fields: ["to"] };
  return { ok: true, value: { name, post: post as Post, honorific, designation: text(input.designation, 120) || null, seat, from, to } };
}
