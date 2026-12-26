// At how many places the member was on time, and at how many not (owner, 26 Dec 2026). Pure.
// Counted from what people marked, against the time to be there: what the organisers asked, or the
// official start. A programme nobody marked is said as "not marked", never guessed.
import { PRIVATE } from "./kinds";
import { dueAt } from "./programme-rules";

/** So many minutes after the time still count as on time. */
export const GRACE_MIN = 5;

export interface ArrivalRow {
  id: string;
  title: string;
  kind: string;
  place: string | null;
  startsAt: Date;
  reachAt: Date | null;
  arrivedAt: Date | null;
}
export interface Arrival {
  id: string;
  title: string;
  place: string | null;
  due: Date;
  arrivedAt: Date | null;
  /** Minutes after the time (below 0: before it); null when nobody marked it. */
  late: number | null;
  state: "onTime" | "late" | "unmarked";
}
export interface OnTime {
  onTime: number;
  late: number;
  unmarked: number;
  /** Of the late ones, in whole minutes. */
  averageLate: number | null;
  rows: Arrival[];
}

export function onTimeOf(list: readonly ArrivalRow[]): OnTime {
  const rows = list
    .filter((p) => p.kind !== PRIVATE)
    .map((p): Arrival => {
      const due = dueAt(p);
      const late = p.arrivedAt ? Math.floor((p.arrivedAt.getTime() - due.getTime()) / 60_000) : null;
      return { id: p.id, title: p.title, place: p.place, due, arrivedAt: p.arrivedAt, late, state: late === null ? "unmarked" : late <= GRACE_MIN ? "onTime" : "late" };
    });
  const of = (s: Arrival["state"]) => rows.filter((r) => r.state === s);
  const late = of("late");
  return { onTime: of("onTime").length, late: late.length, unmarked: of("unmarked").length, averageLate: late.length ? Math.round(late.reduce((n, r) => n + r.late!, 0) / late.length) : null, rows };
}
