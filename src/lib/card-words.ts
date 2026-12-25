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


/** Under the name in a list: the place, and the time asked for when it is not the start. Nothing of a private one. */
export function placeLine(t: Dictionary, c: Pick<ProgrammeCard, "kind" | "place" | "reach">, clock: (hhmm: string) => string): string {
  if (c.kind === "private") return "";
  return [c.place, c.reach ? fmt(t.prog.reachAt, { time: clock(c.reach) }) : null].filter(Boolean).join(" · ");
}
