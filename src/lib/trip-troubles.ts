// What to look at before a trip, and the tickets a changed programme leaves behind. Pure words.
import type { Dictionary } from "@/i18n/dictionaries/en";
import { dmy, fmt } from "@/i18n/format";
import { istDateKey, toInputDateTime } from "@/lib/time";

export interface TripTrouble {
  why: "off" | "licence" | "paper";
  /** The person or the vehicle. */
  name: string;
  /** Only of a paper: which one. */
  paper?: { kind: string; label: string };
  /** The last day it was valid ("YYYY-MM-DD"). */
  until?: string;
}

type Day = Date | null;
/** Somebody switched off, a driving licence or a vehicle's paper that is over on the day of the trip. */
export function tripTroubles(
  day: string,
  t: { driver: { name: string; active: boolean; licenceUntil: Day } | null; vehicle: { name: string; active: boolean; papers: { kind: string; label: string; validUntil: Day }[] } | null; people: { name: string; active: boolean }[] },
): TripTrouble[] {
  const over = (d: Day) => (d && d.toISOString().slice(0, 10) < day ? d.toISOString().slice(0, 10) : undefined);
  const out: TripTrouble[] = [t.driver, t.vehicle, ...t.people].flatMap((x) => (x && !x.active ? [{ why: "off" as const, name: x.name }] : []));
  const licence = t.driver && over(t.driver.licenceUntil);
  if (t.driver && licence) out.push({ why: "licence", name: t.driver.name, until: licence });
  for (const p of t.vehicle?.papers ?? []) {
    const until = over(p.validUntil);
    if (until) out.push({ why: "paper", name: t.vehicle!.name, paper: { kind: p.kind, label: p.label }, until });
  }
  return out;
}

export function troubleText(t: Dictionary, x: TripTrouble): string {
  const w = t.trip;
  if (x.why === "off") return fmt(w.isOff, { name: x.name });
  const date = dmy(x.until ?? "");
  if (x.why === "licence") return fmt(w.licenceOver, { name: x.name, date });
  const kind = x.paper!.kind;
  return fmt(w.paperOver, { name: x.name, paper: x.paper!.label || (t.people.paperKinds[kind as keyof typeof t.people.paperKinds] ?? kind), date });
}

/** "Flight 6E 2131, Kochi – Delhi, 12/01/2027 06:00", one for each flight, train or bus. */
export const ticketLines = (legs: readonly { mode: string; carrier: string | null; fromText: string; toText: string; departsAt: Date }[], t: Dictionary): string[] =>
  legs
    .filter((l) => l.mode !== "car")
    .map((l) => `${[t.trip.modes[l.mode as keyof typeof t.trip.modes] ?? l.mode, l.carrier].filter(Boolean).join(" ")}, ${l.fromText} – ${l.toText}, ${dmy(istDateKey(l.departsAt))} ${toInputDateTime(l.departsAt).slice(11, 16)}`);
