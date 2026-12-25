import type { Dictionary } from "@/i18n/dictionaries/en";
import { dmy, fmt } from "@/i18n/format";
import { validState } from "@/lib/people";

/** Said beside a name when a licence or a paper is over, or ends within 30 days; nothing otherwise. */
export function ValidTag({ w, name, until, today }: { w: Dictionary["people"]; name: string; until?: string; today: string }) {
  const state = validState(until, today);
  if (!until || state === "ok") return null;
  return <span className={`tag ${state === "over" ? "tag-off" : "tag-soon"}`}>{state === "over" ? fmt(w.paperOver, { name }) : fmt(w.paperSoon, { name, date: dmy(until) })}</span>;
}
