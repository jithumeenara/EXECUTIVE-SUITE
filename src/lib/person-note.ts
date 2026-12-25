import type { Dictionary } from "@/i18n/dictionaries/en";
import { dmy, fmt } from "@/i18n/format";
import { isPersonRole } from "@/lib/people";

/** The small line under a person's name: what they do, whose staff they are, and until when. */
export function personNote(w: Dictionary["people"], p: { role: string; ownStaff: boolean; designation: string | null; standIn: boolean; until: string | null; /** The name of the home or office where they work. */ office?: string | null; mainContact?: boolean }): string {
  // Gunman, PA and photographer were chosen before everybody became staff (DECISIONS 36).
  const old = isPersonRole(p.role) && p.role !== "staff" && p.role !== "other" ? w.roles[p.role] : null;
  const days = p.standIn ? (p.until ? fmt(w.standInUntil, { date: dmy(p.until) }) : w.standInShort) : null;
  return [p.designation, old, p.ownStaff ? w.ownStaffShort : w.paStaff, p.office ? (p.mainContact ? fmt(w.mainContactAt, { office: p.office }) : p.office) : null, days].filter(Boolean).join(" · ");
}
