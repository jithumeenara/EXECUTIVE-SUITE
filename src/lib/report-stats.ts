// The sums of the programme report and of the answer-time report. Pure: rows in, numbers out.
// Private programmes are dropped here again (the server already leaves them out of its queries), so
// that no caller can count one by mistake.
import { isSitting } from "@/lib/kinds";
import { KINDS, onSchedule } from "@/lib/programme-rules";
import { mayAnswer, type AlertAnswer, type SentKind } from "@/lib/alerts";
import {
  BUCKETS,
  type AlertRow,
  type AnswerStats,
  type Bucket,
  type ProgrammeRow,
  type ProgrammeStats,
  type TimeStats,
} from "@/lib/report-data";

export const PRIVATE_KIND = "private";

/** Is the programme one the reports may count? Not private, and on the schedule (not an open or declined invitation). */
export const countable = (p: Pick<ProgrammeRow, "kind" | "invitation">) => p.kind !== PRIVATE_KIND && onSchedule(p);

/** Which line of the report a programme falls in; "unmarked" = over but not marked yet. */
export function bucketOf(p: Pick<ProgrammeRow, "status" | "endsAt">, now: Date): Bucket {
  switch (p.status) {
    case "attended":
      return "attended";
    case "missed":
      return "missed";
    case "cancelled":
      return "cancelled";
    case "postponed":
      return "postponed";
    default:
      return p.endsAt.getTime() <= now.getTime() ? "unmarked" : "upcoming";
  }
}

/** The line of the report for a programme on the day sheet (its stored status and the clock-based shown one). */
export function dayBucket(p: { stored: string; status: string }): Bucket {
  if (p.stored === "attended" || p.stored === "missed" || p.stored === "cancelled" || p.stored === "postponed") return p.stored;
  return p.status === "ask" ? "unmarked" : "upcoming";
}

const TOP_PLACES = 10;

export function programmeStats(rows: readonly ProgrammeRow[], now: Date): ProgrammeStats {
  const byBucket = Object.fromEntries(BUCKETS.map((b) => [b, 0])) as Record<Bucket, number>;
  const kinds = new Map<string, { total: number; attended: number }>(KINDS.filter((k) => k !== PRIVATE_KIND && !isSitting(k)).map((k) => [k, { total: 0, attended: 0 }]));
  const places = new Map<string, { name: string; attended: number }>();
  let total = 0;
  for (const p of rows) {
    if (!countable(p)) continue;
    total++;
    const b = bucketOf(p, now);
    byBucket[b]++;
    const k = kinds.get(p.kind) ?? { total: 0, attended: 0 };
    k.total++;
    if (b === "attended") k.attended++;
    kinds.set(p.kind, k);
    if (b === "attended" && p.placeId) {
      const place = places.get(p.placeId) ?? { name: p.placeName ?? "", attended: 0 };
      place.attended++;
      places.set(p.placeId, place);
    }
  }
  return {
    total,
    byBucket,
    byKind: [...kinds.entries()].map(([kind, v]) => ({ kind, ...v })),
    places: places.size,
    topPlaces: [...places.values()].sort((a, b) => b.attended - a.attended || a.name.localeCompare(b.name)).slice(0, TOP_PLACES),
  };
}

// ---- Answer times ----

const PROBES: AlertAnswer[] = [{ type: "left" }, { type: "arrived" }, { type: "later", value: 1 }, { type: "moved", stageId: "x" }, { type: "call" }, { type: "pa" }, { type: "no" }];
/** Does this kind of alert ask for an answer? (The weekly report and "work on the way" only tell.) */
export const asksAnswer = (kind: string) => PROBES.some((a) => mayAnswer(kind as SentKind, a));

/** An alert about a private programme (or a promise on one) is never counted. */
export function isPrivateAlert(a: Pick<AlertRow, "programmeId" | "todoId">, privateProgrammes: ReadonlySet<string>, todoProgramme: ReadonlyMap<string, string | null>): boolean {
  if (a.programmeId && privateProgrammes.has(a.programmeId)) return true;
  const viaTodo = a.todoId ? todoProgramme.get(a.todoId) : null;
  return !!viaTodo && privateProgrammes.has(viaTodo);
}

const round1 = (n: number) => Math.round(n * 10) / 10;

export function timeStats(minutes: readonly number[]): TimeStats {
  if (minutes.length === 0) return { count: 0, median: null, mean: null, fastest: null, slowest: null };
  const s = [...minutes].sort((a, b) => a - b);
  const mid = s.length >> 1;
  const median = s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
  return { count: s.length, median: round1(median), mean: round1(s.reduce((a, x) => a + x, 0) / s.length), fastest: round1(s[0]), slowest: round1(s[s.length - 1]) };
}

/** Minutes from sending to the answer; never negative. */
export const answerMinutes = (a: { sentAt: Date; answeredAt: Date }) => Math.max(0, (a.answeredAt.getTime() - a.sentAt.getTime()) / 60_000);

export function answerStats(rows: readonly AlertRow[], notReached: number): AnswerStats {
  const asked = rows.filter((a) => a.sentAt && asksAnswer(a.kind));
  const done = asked.flatMap((a) => (a.answeredAt ? [{ a, m: answerMinutes({ sentAt: a.sentAt!, answeredAt: a.answeredAt }) }] : []));
  const median = (xs: number[]) => timeStats(xs).median;
  const way = (w: "telegram" | "app") => {
    const mine = done.filter((d) => (d.a.answeredVia === "telegram" ? "telegram" : "app") === w).map((d) => d.m);
    return { way: w, answered: mine.length, median: median(mine) };
  };
  const kinds = [...new Set(asked.map((a) => a.kind))].sort();
  return {
    sent: asked.length,
    answered: done.length,
    waiting: asked.filter((a) => !a.answeredAt && a.state === "open").length,
    noAnswer: asked.filter((a) => !a.answeredAt && a.state !== "open").length,
    time: timeStats(done.map((d) => d.m)),
    within: {
      m5: done.filter((d) => d.m <= 5).length,
      m30: done.filter((d) => d.m > 5 && d.m <= 30).length,
      h2: done.filter((d) => d.m > 30 && d.m <= 120).length,
      later: done.filter((d) => d.m > 120).length,
    },
    byWay: [way("telegram"), way("app")],
    byKind: kinds.map((kind) => {
      const of = asked.filter((a) => a.kind === kind);
      const mine = done.filter((d) => d.a.kind === kind).map((d) => d.m);
      return { kind, sent: of.length, answered: mine.length, median: median(mine) };
    }),
    notReached,
  };
}
