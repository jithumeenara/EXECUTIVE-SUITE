import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { spanOf, type Span } from "@/lib/day-progress";
import { isSitting } from "@/lib/kinds";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { goneAt, isThere, onSchedule, shownStatus, dueAt, nextByDue } from "@/lib/programme-rules";
import { hides, NO_EYES, openTo, type Eyes } from "@/lib/private";
import { istDateKey, istDayRange, toInputDateTime } from "@/lib/time";
import type { Status } from "@/components/ui/status";
import { clashTitles } from "@/server/programme-plan";

// What the programme screens read. Phones are opened here on the server and go only to the page
// that shows them with a Call button; they never reach a list, a log or a message.
// `eyes`: what the reader may see of private programmes (server/private.ts). Without it none: a
// covered one keeps its day, its times and its state, and loses everything else (`hidden`).

const hm = (d: Date) => toInputDateTime(d).slice(11, 16);

export interface ProgrammeCard {
  id: string;
  kind: string;
  /** A private one the reader may not see: only that the time is taken. No title, no place, no page. */
  hidden: boolean;
  title: string;
  date: string;
  start: string;
  /** The time asked for by the organisers; null = at the start. */
  reach: string | null;
  /** The end of a sitting; null for every other programme: nobody typed one. */
  until: string | null;
  /** From when to when it takes the member up, for the day's line. */
  span: Span;
  /** The time to be there. */
  due: Date;
  /** "Left" and "arrived" as marked, for the row of the way. Null for a covered one, and with a ticket: its own row says it. */
  left: Date | null;
  arrived: Date | null;
  place: string | null;
  status: Status;
  stored: string;
  invitation: string | null;
  invitedBy: string | null;
  /** The new day of a postponed one. */
  movedTo: string | null;
  version: number;
}

const cardSelect = {
  id: true,
  kind: true,
  title: true,
  startsAt: true,
  reachAt: true,
  endsAt: true,
  overAt: true,
  trip: { select: { departedAt: true, arrivedAt: true, legs: { select: { departsAt: true } } } },
  status: true,
  invitation: true,
  invitedBy: true,
  version: true,
  place: { select: { name: true } },
  postponedTo: { select: { startsAt: true } },
} as const;

type CardRow = {
  id: string;
  kind: string;
  title: string;
  startsAt: Date;
  reachAt: Date | null;
  endsAt: Date;
  overAt: Date | null;
  trip: { departedAt: Date | null; arrivedAt: Date | null; legs: { departsAt: Date }[] } | null;
  status: string;
  invitation: string | null;
  invitedBy: string | null;
  version: number;
  place: { name: string } | null;
  postponedTo: { startsAt: Date } | null;
};

/** By id: the ones that seem to go on now though they left for a later one (`goneAt`). */
async function goneOf(rows: readonly CardRow[], now: Date): Promise<Map<string, Date>> {
  const on = rows.filter((r) => (r.status === "planned" || r.status === "attended") && !r.overAt && r.startsAt <= new Date(now.getTime() + 6 * 3_600_000) && r.endsAt > now);
  if (!on.length) return new Map();
  const since = new Date(Math.min(...on.map((r) => r.startsAt.getTime())));
  const later = await prisma.programme.findMany({
    where: { ...scheduled, status: { in: ["planned", "attended"] }, startsAt: { gte: since, lt: new Date(now.getTime() + 24 * 3_600_000) } },
    select: { id: true, kind: true, startsAt: true, reachAt: true, placeId: true, trip: { select: { departedAt: true, arrivedAt: true } } },
  });
  return new Map(on.flatMap((r) => {
    const me = later.find((x) => x.id === r.id);
    // When they left for a private one is not said at another either.
    const at = me && goneAt(me, later.filter((x) => x.kind !== "private" || x === me));
    return at && at <= now ? [[r.id, at] as const] : [];
  }));
}

const cardsOf = async (rows: CardRow[], now: Date, eyes: Eyes) => {
  const gone = await goneOf(rows, now);
  return rows.map((r) => toCard(gone.has(r.id) ? { ...r, overAt: gone.get(r.id)! } : r, now, eyes));
};

export function toCard(r: CardRow, now: Date, eyes: Eyes = NO_EYES): ProgrammeCard {
  const hidden = hides(eyes, r);
  // A ticket home after it says nothing about the way there.
  const byRoad = !hidden && !r.trip?.legs.some((l) => l.departsAt < dueAt(r));
  return {
    id: r.id,
    kind: r.kind,
    hidden,
    title: hidden ? "" : r.title,
    date: istDateKey(r.startsAt),
    start: hm(r.startsAt),
    reach: r.reachAt ? hm(r.reachAt) : null,
    until: isSitting(r.kind) ? hm(r.endsAt) : null,
    span: spanOf(r),
    due: dueAt(r),
    left: byRoad ? (r.trip?.departedAt ?? null) : null,
    arrived: byRoad ? (r.trip?.arrivedAt ?? null) : null,
    place: hidden ? null : (r.place?.name ?? null),
    status: shownStatus(r, now),
    stored: r.status,
    invitation: r.invitation,
    invitedBy: hidden ? null : r.invitedBy,
    movedTo: r.postponedTo && !hidden ? istDateKey(r.postponedTo.startsAt) : null,
    version: r.version,
  };
}

const scheduled = { OR: [{ invitation: null }, { invitation: "accepted" }] };

/** The programmes on the schedule between two instants (calendar, ഇന്ന്), in time order. */
export async function cardsBetween(start: Date, end: Date, now: Date, eyes: Eyes = NO_EYES): Promise<ProgrammeCard[]> {
  const rows = await prisma.programme.findMany({ where: { startsAt: { lt: end }, endsAt: { gt: start }, ...scheduled }, select: cardSelect, orderBy: [{ startsAt: "asc" }, { createdAt: "asc" }] });
  return cardsOf(rows, now, eyes);
}

export const cardsOfDay = (dateKey: string, now: Date, eyes: Eyes = NO_EYES) => {
  const { start, end } = istDayRange(dateKey);
  return cardsBetween(start, end, now, eyes);
};

export type ListFilter = "upcoming" | "invitations" | "ask" | "done" | "put" | "no" | "all";
export const LIST_FILTERS: ListFilter[] = ["upcoming", "invitations", "ask", "done", "put", "no", "all"];

/** The programme list: a filter and a search over name and place. A covered one is found by its day only, and asks nothing. */
export async function listCards(filter: ListFilter, q: string, now: Date, eyes: Eyes = NO_EYES, take = 200): Promise<ProgrammeCard[]> {
  const day = searchDay(q, istDateKey(now).slice(0, 4));
  const search = day
    ? { startsAt: { gte: istDayRange(day).start, lt: istDayRange(day).end } }
    : q
    ? { OR: [{ title: { contains: q, mode: "insensitive" as const } }, { place: { name: { contains: q, mode: "insensitive" as const } } }, { invitedBy: { contains: q, mode: "insensitive" as const } }] }
    : {};
  const by: Record<ListFilter, object> = {
    upcoming: { ...scheduled, status: "planned", endsAt: { gt: now } },
    invitations: { invitation: "open" },
    ask: { ...scheduled, status: "planned", endsAt: { lte: now } },
    done: { ...scheduled, status: "attended" },
    put: { ...scheduled, status: "postponed" },
    no: { ...scheduled, status: { in: ["missed", "cancelled"] } },
    all: {},
  };
  const ascending = filter === "upcoming" || filter === "invitations";
  const rows = await prisma.programme.findMany({
    where: { AND: [by[filter], search, (q && !day) || filter === "ask" || filter === "invitations" ? openTo(eyes) : {}] },
    select: cardSelect,
    orderBy: [{ startsAt: ascending ? "asc" : "desc" }, { createdAt: "asc" }],
    take,
  });
  return cardsOf(rows, now, eyes);
}

/** "25/12" or "25/12/2026" typed in the search box: that day. */
function searchDay(q: string, year: string): string | null {
  const m = /^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}))?$/.exec(q.trim());
  if (!m) return null;
  const key = `${m[3] ?? year}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/.test(key) ? key : null;
}

export async function countOpenInvitations(eyes: Eyes = NO_EYES) {
  return prisma.programme.count({ where: { AND: [{ invitation: "open" }, openTo(eyes)] } });
}

export async function countToMark(now: Date, eyes: Eyes = NO_EYES) {
  return prisma.programme.count({ where: { AND: [{ ...scheduled, status: "planned", endsAt: { lte: now } }, openTo(eyes)] } });
}

export interface InvitationCard extends ProgrammeCard {
  clashes: (string | null)[];
  phone: string | null;
}

/** Invitations still to decide, nearest first, each with what it would clash with. */
export async function openInvitations(now: Date, eyes: Eyes = NO_EYES): Promise<InvitationCard[]> {
  const rows = await prisma.programme.findMany({
    where: { AND: [{ invitation: "open" }, openTo(eyes)] },
    select: { ...cardSelect, placeId: true, contactPhoneSealed: true },
    orderBy: { startsAt: "asc" },
    take: 100,
  });
  return Promise.all(
    rows.map(async (r) => ({
      ...toCard(r, now, eyes),
      clashes: await clashTitles(prisma, { id: r.id, title: r.title, startsAt: r.startsAt, reachAt: r.reachAt, endsAt: r.endsAt, placeId: r.placeId }),
      phone: openField(r.contactPhoneSealed, FIELD.programmeContactPhone),
    })),
  );
}

export interface ProgrammeFull extends ProgrammeCard {
  /** Arrived and it goes on: it becomes "attended" by itself when it is over, and shows so already. */
  there: boolean;
  /** The office said so many minutes are enough here, until then; it can be taken back while it is ahead. */
  said: { minutes: number; until: Date } | null;
  description: string | null;
  contactName: string | null;
  /** The member's own messages wait until it is over. */
  quiet: boolean;
  contactPhone: string | null;
  latitude: number | null;
  longitude: number | null;
  link: string | null;
  declineReply: string | null;
  movedFrom: { id: string; date: string } | null;
  movedToId: string | null;
  files: { id: string; fileName: string; contentType: string; sizeBytes: number }[];
  todos: { id: string; text: string; dueOn: string | null; done: boolean; outcome: string | null; note: string | null; closedOn: string | null; work: TodoWork | null }[];
  last: { byId: string | null; name: string | null; at: Date } | null;
  onSchedule: boolean;
  clashes: (string | null)[];
}

/** Null when it is not there, or not for this reader. */
export async function programmeFull(id: string, now: Date, eyes: Eyes = NO_EYES): Promise<ProgrammeFull | null> {
  const p = await prisma.programme.findUnique({
    where: { id },
    select: {
      ...cardSelect,
      placeId: true,
      endSaid: true,
      statusAt: true,
      description: true,
      contactName: true,
      quiet: true,
      contactPhoneSealed: true,
      declineReply: true,
      place: { select: { name: true, latitude: true, longitude: true, link: true } },
      postponedFrom: { select: { id: true, startsAt: true } },
      postponedTo: { select: { id: true, startsAt: true } },
      files: { select: { id: true, fileName: true, contentType: true, sizeBytes: true }, orderBy: { createdAt: "asc" } },
      todos: { select: { id: true, text: true, dueOn: true, doneAt: true, outcome: true, outcomeNote: true, work: todoWork }, orderBy: [{ doneAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }] },
    },
  });
  if (!p || hides(eyes, p)) return null;
  const last = await prisma.auditLog.findFirst({ where: { entityType: "programme", entityId: id }, orderBy: { createdAt: "desc" }, select: { actorId: true, actorName: true, createdAt: true } });
  return {
    ...toCard(p, now, eyes),
    there: isThere(p, now),
    said: p.endSaid && !p.overAt && p.status === "planned" && onSchedule(p) && p.endsAt > now ? { until: p.endsAt, minutes: Math.round((p.endsAt.getTime() - Math.max(p.startsAt.getTime(), p.reachAt?.getTime() ?? 0)) / 60_000) } : null,
    description: p.description,
    contactName: p.contactName,
    quiet: p.quiet,
    contactPhone: openField(p.contactPhoneSealed, FIELD.programmeContactPhone),
    latitude: p.place?.latitude ?? null,
    longitude: p.place?.longitude ?? null,
    link: p.place?.link ?? null,
    declineReply: p.declineReply,
    movedFrom: p.postponedFrom ? { id: p.postponedFrom.id, date: istDateKey(p.postponedFrom.startsAt) } : null,
    movedToId: p.postponedTo?.id ?? null,
    files: p.files,
    todos: p.todos.map((t) => ({ id: t.id, text: t.text, dueOn: t.dueOn ? t.dueOn.toISOString().slice(0, 10) : null, done: t.doneAt !== null, ...closing(t), work: toTodoWork(t.work) })),
    last: last ? { byId: last.actorId, name: last.actorName, at: last.createdAt } : null,
    onSchedule: onSchedule(p),
    clashes: p.invitation === "open" ? await clashTitles(prisma, { id: p.id, title: p.title, startsAt: p.startsAt, reachAt: p.reachAt, endsAt: p.endsAt, placeId: p.placeId }) : [],
  };
}

/** The next programme on the schedule: the first one to be at from now. */
export async function nextProgramme(now: Date) {
  const list = await prisma.programme.findMany({
    where: { AND: [{ OR: [{ startsAt: { gt: now } }, { reachAt: { gt: now } }] }, scheduled], status: "planned" },
    orderBy: { startsAt: "asc" },
    take: 50,
    select: { id: true, title: true, kind: true, startsAt: true, reachAt: true },
  });
  const p = nextByDue(list, now);
  return p ? { ...p, due: dueAt(p), date: istDateKey(p.startsAt) } : null;
}

export interface TodoRow {
  id: string;
  text: string;
  dueOn: string | null;
  done: boolean;
  /** How it ended: "work", "done" or "cannot"; its words, and the day. */
  outcome: string | null;
  note: string | null;
  closedOn: string | null;
  /** Where it was promised. */
  programme: { id: string; title: string; kind: string; date: string } | null;
  work: TodoWork | null;
}

const closing = (t: { outcome: string | null; outcomeNote: string | null; doneAt: Date | null }) => ({ outcome: t.outcome, note: t.outcomeNote, closedOn: t.doneAt ? istDateKey(t.doneAt) : null });

/** The work made from a promise, and how far its file is. */
export interface TodoWork {
  id: string;
  name: string;
  stage: string | null;
  since: string | null;
  finished: boolean;
}
type WorkRow = { id: string; name: string; removedAt: Date | null; moves: { onDay: Date; stage: { name: string; mark: string | null } }[] } | null;
const todoWork = { select: { id: true, name: true, removedAt: true, moves: { orderBy: [{ onDay: "desc" }, { createdAt: "desc" }], take: 1, select: { onDay: true, stage: { select: { name: true, mark: true } } } } } } as const satisfies Prisma.WorkDefaultArgs;
/** A work that was taken off is no longer shown: the promise is open for another one. */
const toTodoWork = (w: WorkRow): TodoWork | null =>
  !w || w.removedAt ? null : { id: w.id, name: w.name, stage: w.moves[0]?.stage.name ?? null, since: w.moves[0]?.onDay.toISOString().slice(0, 10) ?? null, finished: w.moves[0]?.stage.mark === "finished" || w.moves[0]?.stage.mark === "billPassed" };

const todoSelect = { id: true, text: true, dueOn: true, doneAt: true, outcome: true, outcomeNote: true, programme: { select: { id: true, title: true, kind: true, startsAt: true } }, work: todoWork } as const;
const toTodo = (t: { id: string; text: string; dueOn: Date | null; doneAt: Date | null; outcome: string | null; outcomeNote: string | null; programme: { id: string; title: string; kind: string; startsAt: Date } | null; work: WorkRow }): TodoRow => ({
  id: t.id,
  text: t.text,
  dueOn: t.dueOn ? t.dueOn.toISOString().slice(0, 10) : null,
  done: t.doneAt !== null,
  ...closing(t),
  programme: t.programme ? { id: t.programme.id, title: t.programme.title, kind: t.programme.kind, date: istDateKey(t.programme.startsAt) } : null,
  work: toTodoWork(t.work),
});

/** Promises of a private programme are only for those who see it. */
const todoFor = (eyes: Eyes) => ({ OR: [{ programmeId: null }, { programme: openTo(eyes) }] });

/** Not done yet: the earliest day first, those without a day last. */
export async function openTodos(eyes: Eyes = NO_EYES, take = 300): Promise<TodoRow[]> {
  const rows = await prisma.todo.findMany({ where: { AND: [{ doneAt: null }, todoFor(eyes)] }, select: todoSelect, orderBy: [{ dueOn: { sort: "asc", nulls: "last" } }, { createdAt: "asc" }], take });
  return rows.map(toTodo);
}

/** Not done yet and without a work: what a new work can be made from. */
export async function todosForWork(eyes: Eyes = NO_EYES): Promise<TodoRow[]> {
  const rows = await prisma.todo.findMany({ where: { AND: [{ doneAt: null, OR: [{ workId: null }, { work: { removedAt: { not: null } } }] }, todoFor(eyes)] }, select: todoSelect, orderBy: { createdAt: "desc" }, take: 200 });
  return rows.map(toTodo);
}

/** Done in the last 30 days, newest first. */
export async function doneTodos(now: Date, eyes: Eyes = NO_EYES): Promise<TodoRow[]> {
  const rows = await prisma.todo.findMany({ where: { AND: [{ doneAt: { gte: new Date(now.getTime() - 30 * 86_400_000) } }, todoFor(eyes)] }, select: todoSelect, orderBy: { doneAt: "desc" }, take: 50 });
  return rows.map(toTodo);
}

/** Promises due today or already late (ഇന്ന് → മറുപടി വേണ്ടത്). One with a work of its own is seen to there: its file has its own alerts. */
export async function dueTodos(todayKey: string, eyes: Eyes = NO_EYES): Promise<TodoRow[]> {
  const rows = await prisma.todo.findMany({ where: { AND: [{ doneAt: null, dueOn: { lte: new Date(`${todayKey}T00:00:00Z`) }, OR: [{ workId: null }, { work: { removedAt: { not: null } } }] }, todoFor(eyes)] }, select: todoSelect, orderBy: { dueOn: "asc" }, take: 20 });
  return rows.map(toTodo);
}
