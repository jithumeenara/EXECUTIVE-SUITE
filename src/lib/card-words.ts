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

/** What a card is called: a private one the reader may not see has only the word for it. */
export const cardTitle = (t: Dictionary, c: Pick<ProgrammeCard, "hidden" | "title">) => (c.hidden ? t.prog.privateBusy : c.title);
/** Its page; none for a covered one. */
export const cardHref = (c: Pick<ProgrammeCard, "hidden" | "id">) => (c.hidden ? undefined : `/programmes/${c.id}`);

/** It takes the member's time: planned or attended, not called off, moved or missed. */
export const holds = (c: Pick<ProgrammeCard, "stored">) => c.stored === "planned" || c.stored === "attended";

/** Under the name in a list: the place, and the time asked for when it is not the start and still ahead. Nothing of a covered one. */
export function placeLine(t: Dictionary, c: Pick<ProgrammeCard, "hidden" | "place" | "reach" | "until" | "status">, clock: (hhmm: string) => string): string {
  if (c.hidden) return "";
  return [c.until ? fmt(t.prog.untilTime, { time: clock(c.until) }) : null, c.place, c.reach && c.status === "next" ? fmt(t.prog.reachAt, { time: clock(c.reach) }) : null].filter(Boolean).join(" · ");
}
