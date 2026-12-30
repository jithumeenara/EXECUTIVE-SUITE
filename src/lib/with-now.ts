// Which trip says who is with the member at this minute (owner, 27 Dec 2026; UPDATE10). Pure.

export interface Around {
  id: string;
  due: Date;
  startsAt: Date;
  endsAt: Date;
  /** Left from there, said or because they left for a later one. */
  overAt: Date | null;
  departedAt: Date | null;
  arrivedAt: Date | null;
}
export type Standing = "way" | "on" | "next" | "last";

/** After the last one of the day its people still count so long, when nobody said they left. */
const AFTER_MS = 3 * 3_600_000;

/** On the way, else at a programme, else the next one, else the last one until they left from there. */
export function withNow(list: readonly Around[], now: Date): { id: string; as: Standing } | null {
  const by = (x: (p: Around) => number) => [...list].sort((a, b) => x(b) - x(a));
  const way = by((p) => p.departedAt?.getTime() ?? 0).find((p) => p.departedAt && p.departedAt <= now && !p.arrivedAt && !p.overAt && now < p.endsAt);
  if (way) return { id: way.id, as: "way" };
  const on = by((p) => p.startsAt.getTime()).find((p) => !p.overAt && now < p.endsAt && (p.arrivedAt ? p.arrivedAt <= now : p.startsAt <= now));
  if (on) return { id: on.id, as: "on" };
  const next = by((p) => -p.due.getTime()).find((p) => !p.overAt && p.startsAt > now);
  if (next) return { id: next.id, as: "next" };
  const last = by((p) => p.endsAt.getTime()).find((p) => p.endsAt <= now);
  return last && !last.overAt && now.getTime() - last.endsAt.getTime() < AFTER_MS ? { id: last.id, as: "last" } : null;
}
