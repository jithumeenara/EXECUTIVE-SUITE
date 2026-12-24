import type { Dictionary } from "@/i18n/dictionaries/en";
import { dmy, fmt } from "@/i18n/format";
import type { ProgrammeCard } from "@/server/programmes";

/** The words under a card: "Upcoming", "Postponed → 29/12", "Not attended", "Cancelled". */
export function cardStatusText(t: Dictionary, c: ProgrammeCard): string {
  if (c.status === "put" && c.movedTo) return fmt(t.statusShort.postponedTo, { date: dmy(c.movedTo).slice(0, 5) });
  if (c.stored === "missed") return t.statusShort.notAttended;
  if (c.stored === "cancelled") return t.prog.cancelled;
  return t.status[c.status];
}

