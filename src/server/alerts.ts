import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Locale } from "@/i18n/locale";
import type { AskWhen } from "@/lib/action-result";
import { AGAIN_DEFAULT } from "@/lib/ask-again";
import { asksDone, AT_ONCE, isInfo, MORNING, ON_THE_SPOT, QUICK, isSentKind, mayAnswer, nextRound, recipientsFor, truthOf, type AlertAnswer, type AlertKey, type Clock, type SentKind } from "@/lib/alerts";
import { at, dueForDone, dueForFund, dueForPromise, dueForWork, dueWeekly, truths, ANSWER_FOR_MS, DONE_FOR_MS, PAPER_DAYS, type Due, type DueWork, type Facts, type Limits } from "@/lib/alert-due";
import type { Answered, Reader } from "@/lib/alert-text";
import { asksOffice, forBase, noteKeyOf } from "@/lib/journey-due";
import { AT_STATION } from "@/lib/journey-rules";
import { prisma } from "@/lib/db";
import { MOVE_OFFICERS } from "@/lib/officers";
import { DEFAULT_RADIUS_KM } from "@/lib/on-the-way";
import { fyOf, periodEnd, periodStart } from "@/lib/fund-sums";
import { addDaysKey, istDateKey, istDayRange } from "@/lib/time";
import { holdOf } from "@/lib/work-rules";
import { loginId, personId, type Doer } from "@/server/alert-settle";
import { dueMoves, duePapers, lockForLonger } from "@/server/alert-moves";
import { audit } from "@/server/audit";
import { activeFunds, electionPeriods, fundOverview, toMoves } from "@/server/funds";
import { dueJourneys, peopleOfLeg } from "@/server/journey-alerts";
import { endLinks, legEntity, legName, lockedLeg, markLegIn } from "@/server/journeys";
import { getMember } from "@/server/member";
import { dueDelays } from "@/server/delays";
import { officeLeader } from "@/server/greetings";
import { membersAmong } from "@/server/member-people";
import { isLateCase } from "@/lib/greeting";
import { dueDaySheet } from "@/server/day-sheet";
import { dueOnTheWay, peopleOnTheWay } from "@/server/on-the-way";
import { loginsSeeing } from "@/server/private";
import { getSetting } from "@/server/system-settings";
import { markOverIn, markTripIn, whenAsked } from "@/server/trip-marks";
import { addHoldDaysIn, moveFileIn } from "@/server/works";

// The alerts of REBUILD.md 7: which are true now, who gets them, and what an answer does. The words
// are in src/lib/alert-text.ts, sending is in src/server/alert-send.ts. Run every minute by the
// worker. The unique key of an alert means that a restart, a second worker or a retry makes nothing
// twice; the first answer (row locks) counts, whether it comes from the app or from Telegram.

type Tx = Prisma.TransactionClient;
const json = (f: Facts) => f as Prisma.InputJsonObject;
export const factsOf = (v: unknown) => (v && typeof v === "object" ? (v as Facts) : {});

/** Minutes before the time to leave that "left yet?" is asked. */
export const LEAD_DEFAULT = 15;

/** Limits of time at the station: at least and at most so many minutes. */
export const STATION_SPAN = [5, 300] as const;
const whole = (v: string | null, fallback: number | null, min: number, max: number) => (!v ? fallback : /^\d{1,4}$/.test(v) && Number(v) >= min && Number(v) <= max ? Number(v) : null);

/** The settings of the alerts, with the number used when nothing is saved (null: no alert). */
export const LIMIT_KEYS = ["decisionDays", "completionDays", "noPaymentDays", "leadMinutes", "wayKm", "wayFinished", "flightMinutes", "trainMinutes", "askAgain"] as const;
export type LimitKey = (typeof LIMIT_KEYS)[number];
export const usualLimit = (key: LimitKey, post: string): number | null => (key === "leadMinutes" ? LEAD_DEFAULT : key === "wayKm" ? DEFAULT_RADIUS_KM : key === "flightMinutes" ? AT_STATION.flight : key === "trainMinutes" ? AT_STATION.train : key === "askAgain" ? AGAIN_DEFAULT : key === "noPaymentDays" || key === "wayFinished" || post === "MLA" ? null : key === "decisionDays" ? 45 : 365);

/** The time limits of the settings; starting values only for a member of parliament (6.4a). */
export async function alertLimits(post: string): Promise<Limits & { lead: number }> {
  const [decision, completion, payment, lead] = await Promise.all(LIMIT_KEYS.map((k) => getSetting(`alerts.${k}`)));
  return {
    decisionDays: whole(decision, usualLimit("decisionDays", post), 1, 3650),
    completionDays: whole(completion, usualLimit("completionDays", post), 1, 3650),
    noPaymentDays: whole(payment, usualLimit("noPaymentDays", post), 1, 3650),
    lead: whole(lead, LEAD_DEFAULT, 5, 180) ?? LEAD_DEFAULT,
  };
}

const promisedAt = { select: { id: true, title: true, kind: true, startsAt: true } } as const;
const toPromisedAt = (p: { id: string; title: string; kind: string; startsAt: Date } | null) => (p ? { id: p.id, title: p.title, private: p.kind === "private", on: istDateKey(p.startsAt) } : null);

/** Every alert that is true now; null before the member is filled in. */
export async function dueNow(now: Date): Promise<Due[] | null> {
  const member = await getMember();
  if (!member) return null;
  const today = istDateKey(now);
  const [limits, election, funds] = await Promise.all([alertLimits(member.post), electionPeriods(), activeFunds()]);
  const out: Due[] = [];

  const works = await prisma.work.findMany({
    where: { removedAt: null, category: { fund: { active: true } } },
    select: {
      id: true,
      name: true,
      spent: true,
      followUpOn: true,
      plans: { where: { mode: { not: "skipped" }, expectedOn: { not: null }, stage: { removedAt: null } }, select: { stageId: true, expectedOn: true, stage: { select: { name: true } } } },
      moves: { select: { id: true, onDay: true, createdAt: true, stage: { select: { id: true, name: true, alertDays: true, mark: true } }, ...MOVE_OFFICERS, extensions: { select: { days: true } } } },
    },
  });
  let waiting = 0;
  let moving = 0;
  for (const w of works) {
    const moves = toMoves(w.moves);
    const hold = holdOf(moves, today, election);
    if (hold?.state === "ask") waiting++;
    else if (hold?.state === "next") moving++;
    const reached = new Set(moves.map((m) => m.stage.id));
    const work: DueWork = {
      id: w.id,
      name: w.name,
      moves,
      hold,
      spent: Number(w.spent),
      followUpOn: w.followUpOn?.toISOString().slice(0, 10) ?? null,
      ahead: w.plans.filter((p) => !reached.has(p.stageId)).map((p) => ({ stageId: p.stageId, name: p.stage.name, on: p.expectedOn!.toISOString().slice(0, 10) })),
    };
    out.push(...dueForWork(work, today, now, election, limits));
  }

  const fy = fyOf(today);
  const week: Facts = {};
  for (const [i, f] of funds.entries()) {
    const v = await fundOverview(f.id, member, today, fy);
    if (!v) continue;
    out.push(...dueForFund({ id: f.id, name: f.name, fy: periodStart(v.span, fy), span: v.span.years, end: periodEnd(v.span, fy) ?? member.to, limit: v.year.limit, used: v.year.used, left: v.year.balance }, today, now));
    if (i < 3 && v.year.balance !== null) {
      week[`fund${i}`] = f.name;
      week[`left${i}`] = v.year.balance;
    }
  }
  const { start } = istDayRange(today);
  const programmes = await prisma.programme.count({ where: { startsAt: { gte: start, lt: istDayRange(addDaysKey(today, 7)).start }, status: "planned", OR: [{ invitation: null }, { invitation: "accepted" }] } });
  const monday = dueWeekly(today, { programmes, waiting, moving, ...week });
  if (monday) out.push(monday);

  out.push(...(await dueMoves(now, limits.lead)), ...(await dueDelays(now)), ...(await dueJourneys(now, limits.lead)), ...(await duePapers(today, now)));

  const promises = await prisma.todo.findMany({ where: { doneAt: null, dueOn: { gte: new Date(`${today}T00:00:00Z`), lte: new Date(`${addDaysKey(today, 1)}T00:00:00Z`) } }, select: { id: true, text: true, dueOn: true, programme: promisedAt } });
  for (const p of promises) {
    const d = dueForPromise({ id: p.id, text: p.text, dueOn: p.dueOn!.toISOString().slice(0, 10), programme: toPromisedAt(p.programme) }, today, now);
    if (d) out.push(d);
  }

  // Ticked done in the last day. Nobody reads the Global Admin's name (DECISIONS 41): then "The office".
  const done = await prisma.todo.findMany({ where: { doneAt: { gt: new Date(now.getTime() - DONE_FOR_MS) } }, select: { id: true, text: true, doneAt: true, doneById: true, outcome: true, outcomeNote: true, programme: promisedAt }, orderBy: { doneAt: "desc" }, take: 100 });
  const names = new Map((await prisma.user.findMany({ where: { id: { in: done.flatMap((p) => (p.doneById ? [p.doneById] : [])) }, role: { not: "superadmin" } }, select: { id: true, name: true } })).map((u) => [u.id, u.name]));
  for (const p of done) out.push(dueForDone({ id: p.id, text: p.text, doneAt: p.doneAt!, by: names.get(p.doneById ?? "") ?? null, how: p.outcome, note: p.outcomeNote, programme: toPromisedAt(p.programme) }));
  return out;
}

/** After the time to leave, "leaving by … gets us there" is no longer said. */
const withLate = (f: Facts, sendFrom: Date): Facts => (typeof f.leaveBy === "string" ? { ...f, late: sendFrom >= new Date(f.leaveBy) } : f);

/** Makes the alerts that are true and new, brings the waiting ones up to date, closes the rest. */
export async function refreshAlerts(now: Date): Promise<{ made: number; closed: number }> {
  const due = await dueNow(now);
  if (!due) return { made: 0, closed: 0 };
  // On its own: when the works on the way cannot be read, the other alerts go on, and an open
  // message about the way is left as it is (not known is not "no longer true").
  let wayKnown = true;
  try {
    due.push(...(await dueOnTheWay(now)));
  } catch (err) {
    wayKnown = false;
    console.error("Works on the way not read:", err instanceof Error ? err.message : err);
  }
  let sheetKnown = true;
  try {
    const sheet = await dueDaySheet(now);
    if (sheet) due.push(sheet);
  } catch (err) {
    sheetKnown = false;
    console.error("The day's schedule not read:", err instanceof Error ? err.message : err);
  }
  const open = await prisma.alert.findMany({ where: { state: "open" }, select: { id: true, key: true, kind: true, facts: true, sendFrom: true, expiresAt: true } });
  const asked = new Set(open.map((a) => truthOf(a.key)));
  let made = 0;
  for (const d of due) {
    // The same question is open already (an earlier round, or last month's).
    if (!d.fresh || asked.has(truthOf(d.key))) continue;
    const { count } = await prisma.alert.createMany({
      data: [{ key: d.key, kind: d.kind, programmeId: d.programmeId, workId: d.workId, fundId: d.fundId, todoId: d.todoId, facts: json(withLate(d.facts, d.sendFrom)), sendFrom: d.sendFrom, expiresAt: d.expiresAt }],
      skipDuplicates: true,
    });
    made += count;
  }
  const still = truths(due);
  let closed = 0;
  for (const a of open) {
    if (((a.kind === "onTheWay" && !wayKnown) || (a.kind === "daySheet" && !sheetKnown)) && a.expiresAt > now) continue;
    const d = still.get(truthOf(a.key));
    if (!d || a.expiresAt <= now) {
      closed += (await prisma.alert.updateMany({ where: { id: a.id, state: "open" }, data: { state: "closed", answeredAt: now } })).count;
      continue;
    }
    // jsonb keeps its own key order, so the parts are compared, not the text.
    const old = factsOf(a.facts);
    // More time was asked for: "arrived on time" is no answer any more.
    const facts: Facts = { ...withLate(d.facts, a.sendFrom), ...(old.waited ? { waited: true, onTime: false } : {}) };
    if (Object.keys(facts).some((k) => facts[k] !== old[k])) await prisma.alert.updateMany({ where: { id: a.id, state: "open" }, data: { facts: json(facts) } });
  }
  return { made, closed };
}

export interface Recipient {
  userId: string | null;
  personId: string | null;
  sendFrom: Date;
}

interface AlertRow {
  id: string;
  kind: string;
  programmeId: string | null;
  workId: string | null;
  todoId: string | null;
  sendFrom: Date;
  facts?: unknown;
  toldAt?: Date | null;
}

/** The private programme a promise belongs to; "gone" when it was one that cannot be looked up any more. */
async function privateOf(db: Tx, a: AlertRow): Promise<string | "gone" | null> {
  const p = a.todoId ? (await db.todo.findUnique({ where: { id: a.todoId }, select: { programme: { select: { id: true, kind: true } } } }))?.programme : null;
  return p ? (p.kind === "private" ? p.id : null) : factsOf(a.facts).private ? "gone" : null;
}

/** Who gets this alert, as the Global Admin chose; somebody on the trip who has a login counts once. */
export async function recipientsOf(db: Tx, a: AlertRow): Promise<Recipient[]> {
  if (!isSentKind(a.kind)) return [];
  const out = new Map<string, Recipient>();
  const add = (r: { userId?: string | null; personId?: string | null }, sendFrom = a.sendFrom) => {
    const k = r.userId ? `u${r.userId}` : `p${r.personId}`;
    if (!out.has(k)) out.set(k, { userId: r.userId ?? null, personId: r.userId ? null : (r.personId ?? null), sendFrom });
  };
  const logins = await db.user.findMany({ where: { active: true, alertLabel: { in: ["executive", "pa"] } }, select: { id: true, alertLabel: true } });
  const pas = logins.filter((u) => u.alertLabel === "pa");
  // A person of the list: their login when they have one that is switched on, else themself.
  const addPerson = (p: { id: string; active: boolean; userId: string | null; userActive: boolean }) => {
    if (!p.active) return;
    if (p.userId) return p.userActive ? add({ userId: p.userId }) : undefined;
    add({ personId: p.id });
  };
  const people = async (where: Prisma.PersonWhereInput) => {
    const rows = await db.person.findMany({ where, select: { id: true, active: true, userId: true } });
    const ids = rows.flatMap((r) => (r.userId ? [r.userId] : []));
    const on = new Set((await db.user.findMany({ where: { id: { in: ids }, active: true }, select: { id: true } })).map((u) => u.id));
    return rows.map((r) => ({ ...r, userActive: !!r.userId && on.has(r.userId) }));
  };

  // The word after "arrived" or "left": the member, the office leader, and for a late one those with them.
  // It goes by the switches of "running late".
  if (a.kind === "greeting") {
    const facts = factsOf(a.facts);
    const to = recipientsFor("runningLate", await db.alertRecipient.findUnique({ where: { alert: "runningLate" }, select: { executive: true, pa: true, along: true, driver: true } }));
    if (to.executive) for (const u of logins) if (u.alertLabel === "executive") add({ userId: u.id });
    const leader = to.pa ? await officeLeader(db) : null;
    if (leader) for (const p of await people({ id: leader.id })) addPerson(p);
    if (isLateCase(String(facts.gc)) && a.programmeId && (to.along || to.driver)) {
      const t = await db.trip.findUnique({ where: { programmeId: a.programmeId }, select: { driverId: true, people: { select: { personId: true } } } });
      const ids = [...(to.along ? (t?.people.map((p) => p.personId) ?? []) : []), ...(to.driver && t?.driverId ? [t.driverId] : [])];
      const member = await membersAmong(db, ids);
      if (ids.length) for (const p of await people({ id: { in: ids.filter((x) => !member.has(x)) } })) addPerson(p);
    }
    return [...out.values()];
  }
  // About a promise of a private programme only those who see it are told; none of the PAs: the MP or MLA.
  const secret = a.kind === "promise" || a.kind === "taskDone" ? await privateOf(db, a) : null;
  if (secret === "gone") return [];
  const seeing = secret ? new Set(await loginsSeeing(db, secret)) : null;
  if (a.kind === "promise") {
    const to = pas.filter((u) => !seeing || seeing.has(u.id));
    for (const u of to.length || !seeing ? to : logins.filter((x) => x.alertLabel === "executive")) add({ userId: u.id });
  }
  if (a.kind === "followUp") {
    const w = a.workId ? await db.work.findUnique({ where: { id: a.workId }, select: { responsibleId: true } }) : null;
    if (w?.responsibleId) for (const p of await people({ id: w.responsibleId })) addPerson(p);
    // Nobody is responsible, or that person has left: the PAs.
    if (out.size === 0) for (const u of pas) add({ userId: u.id });
  }
  if (a.kind === "promise" || a.kind === "followUp") return [...out.values()];

  // The person in charge of the home or office it is about.
  const facts = factsOf(a.facts);
  if (a.kind === "journey" && typeof facts.baseId === "string") {
    const b = await db.memberBase.findUnique({ where: { id: facts.baseId }, select: { inChargeId: true } });
    if (b?.inChargeId) for (const p of await people({ id: b.inChargeId })) addPerson(p);
    if (forBase(facts)) return [...out.values()];
  }

  const row = await db.alertRecipient.findUnique({ where: { alert: a.kind }, select: { executive: true, pa: true, along: true, driver: true } });
  const to = recipientsFor(a.kind as AlertKey, row);
  // Nobody on the trip answered: the PAs, whatever the switches say.
  if (to.pa || a.toldAt) for (const u of pas) add({ userId: u.id });
  if (to.executive) {
    // "Still not moved": the PA first, the executive the next day.
    const from = a.kind === "fileStill" && to.pa && pas.length > 0 ? at(addDaysKey(istDateKey(a.sendFrom), 1), MORNING) : a.sendFrom;
    for (const u of logins) if (u.alertLabel === "executive") add({ userId: u.id }, from);
  }
  // Whoever else the Global Admin ticked for the day's schedule.
  if (a.kind === "daySheet") for (const p of await people({ active: true, daySheet: true })) addPerson(p);
  if (a.kind === "paperEnds") {
    // Only the driver it is about.
    const id = to.driver ? factsOf(a.facts).driverId : null;
    if (typeof id === "string") for (const p of await people({ id })) addPerson(p);
  } else if (a.kind !== "journey" && (to.along || to.driver)) {
    const leg = typeof facts.legId === "string" ? await peopleOfLeg(db, facts.legId) : null;
    if (a.programmeId || leg?.tripId) {
      const t = await db.trip.findUnique({ where: leg?.tripId ? { id: leg.tripId } : { programmeId: a.programmeId! }, select: { driverId: true, people: { select: { personId: true } } } });
      const ids = [...(to.along ? (t?.people.map((p) => p.personId) ?? []) : []), ...(to.driver && t?.driverId ? [t.driverId] : [])];
      if (ids.length) for (const p of await people({ id: { in: ids } })) addPerson(p);
    } else if (a.kind === "onTheWay" || typeof facts.legId === "string") {
      // It tells where the member goes: only those who go along or drive that day.
      const day = await peopleOnTheWay(db, leg?.day ?? (a.kind === "onTheWay" && typeof facts.day === "string" ? facts.day : istDateKey(a.sendFrom)));
      const ids = [...(to.along ? day.along : []), ...(to.driver ? day.drivers : [])];
      if (ids.length) for (const p of await people({ id: { in: ids } })) addPerson(p);
    } else {
      // Not about a trip: everybody of that kind in the list, because the Global Admin chose it.
      const roles: Prisma.PersonWhereInput[] = [...(to.driver ? [{ role: "driver" }] : []), ...(to.along ? [{ role: { not: "driver" } }] : [])];
      for (const p of await people({ active: true, OR: roles })) addPerson(p);
    }
  }
  if (a.kind === "runningLate") {
    const leader = to.pa ? await officeLeader(db) : null;
    if (leader) for (const p of await people({ id: leader.id })) addPerson(p);
    // Whoever has read the word about this mark already.
    if (typeof facts.gDone === "string") {
      const had = await db.alertDelivery.findMany({ where: { sentAt: { not: null }, alert: { key: facts.gDone } }, select: { userId: true, personId: true } });
      return [...out.values()].filter((r) => !had.some((h) => h.userId === r.userId && h.personId === r.personId));
    }
  }
  // A promise made at a private programme, or at one that is deleted now (it may have been private),
  // is told to logins only.
  if (a.kind === "taskDone") {
    const p = a.todoId ? (await db.todo.findUnique({ where: { id: a.todoId }, select: { programme: { select: { kind: true } } } }))?.programme : null;
    if (!p || seeing) return [...out.values()].filter((r) => r.userId && (!seeing || seeing.has(r.userId)));
  }
  return [...out.values()];
}

/** One delivery for each person of every alert that may go out now; people taken off are dropped. */
export async function addDeliveries(now: Date): Promise<void> {
  const due = await prisma.alert.findMany({ where: { state: "open", sendFrom: { lte: now }, expiresAt: { gt: now } }, select: { id: true, kind: true, programmeId: true, workId: true, todoId: true, sendFrom: true, facts: true, toldAt: true, deliveries: { select: { id: true, userId: true, personId: true, sentAt: true, pushedAt: true } } } });
  for (const a of due) {
    const want = await recipientsOf(prisma, a);
    const has = (r: Recipient) => a.deliveries.some((d) => d.userId === r.userId && d.personId === r.personId);
    const missing = want.filter((r) => !has(r));
    if (missing.length) await prisma.alertDelivery.createMany({ data: missing.map((r) => ({ alertId: a.id, userId: r.userId, personId: r.personId, sendFrom: r.sendFrom })), skipDuplicates: true });
    const gone = a.deliveries.filter((d) => !d.sentAt && !d.pushedAt && !want.some((r) => r.userId === d.userId && r.personId === d.personId)).map((d) => d.id);
    if (gone.length) await prisma.alertDelivery.deleteMany({ where: { id: { in: gone }, sentAt: null, pushedAt: null } });
  }
}

/** How a message speaks to this person. */
export async function readerOf(who: { user: { id?: string; name: string; locale: string; alertLabel: string } | null; person: { id?: string; name: string; locale: string } | null }): Promise<Reader> {
  const p = who.user ?? who.person;
  const locale: Locale = p?.locale === "en" ? "en" : "ml";
  const leader = await officeLeader();
  const isLeader = !!leader && (who.user ? leader.userId === who.user.id : leader.id === who.person?.id);
  const honorific = who.user?.alertLabel === "executive" ? ((await getMember())?.honorific ?? "sir") : null;
  return { honorific, name: p?.name ?? "", locale, outside: !who.user, id: p?.id, leader: isLeader };
}

export type AnswerResult = { ok: true; answered: Answered } | { ok: false; why: "gone" | "answered" | "settled" | "tooLate" | "timeFuture" | "timeOrder"; name: string | null } | { ok: false; why: "when"; when: AskWhen; name: null };

const unitOf = (kind: string) => (isSentKind(kind) ? (QUICK[kind]?.unit ?? "days") : "days");

/** Nobody reads the Global Admin's name (DECISIONS 41): without a name the message says "The office". Read again each time, so what is stored already is covered too. */
const answeredBy = async (a: { answeredById: string | null; answeredName: string | null }) =>
  a.answeredById && (await prisma.user.findUnique({ where: { id: a.answeredById }, select: { role: true } }))?.role === "superadmin" ? null : a.answeredName;

export const answeredOf = async (a: { kind: string; answeredById: string | null; state: string; answer: string | null; answerValue: number | null; answeredAt: Date | null; answeredName: string | null; facts: unknown }): Promise<Answered> => ({ state: a.state, answer: a.answer, value: a.answerValue, at: a.answeredAt, name: await answeredBy(a), facts: factsOf(a.facts), unit: unitOf(a.kind) });

/** Days until "I will call" or "the PA will see to it" is asked about again. */
const CALL_AGAIN_DAYS = 3;

/**
 * One answer, from the app or from Telegram. The caller has checked that this person may give it
 * (a login, or somebody this alert was sent to). The first one counts; every later one changes
 * nothing and is told who answered. "Late" never changes the programme's official time.
 */
export async function answerAlert(d: Doer, alertId: string, answer: AlertAnswer, now = new Date()): Promise<AnswerResult> {
  const today = istDateKey(now);
  if (answer.type === "left" && !answer.at) {
    const a = await prisma.alert.findUnique({ where: { id: alertId }, select: { kind: true, state: true, programmeId: true } });
    const when = a?.kind === "leftYet" && a.state === "open" && a.programmeId ? await whenAsked(a.programmeId, "left", now) : null;
    if (when) return { ok: false, why: "when", when, name: null };
  }
  const ok = await prisma.$transaction(async (tx): Promise<boolean | "tooLate" | "timeFuture" | "timeOrder"> => {
    const a = await tx.alert.findUnique({ where: { id: alertId } });
    if (!a || a.state !== "open" || !isSentKind(a.kind) || !mayAnswer(a.kind, answer)) return false;
    const facts = factsOf(a.facts);
    if (answer.type === "did" && !asksDone(a.kind, facts)) return false;

    if (answer.type === "left" || answer.type === "arrived") {
      if (answer.type === "arrived" && answer.at === "due" && !facts.onTime) return "tooLate";
      const r = a.kind === "overYet" ? await markOverIn(tx, d, a.programmeId!, now, answer.at === "now" ? undefined : (answer.at as Clock | undefined)) : await markTripIn(tx, d, a.programmeId!, answer.type, now, answer.at);
      if (!r.ok) return r.say === "timeFuture" || r.say === "timeOrder" ? r.say : "tooLate";
      // Marked before this alert was made: it is settled, not answered by this person.
      if (r.already) await tx.alert.updateMany({ where: { id: a.id, state: "open" }, data: { state: "closed", answeredAt: now } });
      return !r.already;
    }

    if (answer.type === "landed") {
      const r = await markLegIn(tx, d, String(facts.legId), "landed", now);
      if (!r.ok) return "tooLate";
      if (r.already) await tx.alert.updateMany({ where: { id: a.id, state: "open" }, data: { state: "closed", answeredAt: now } });
      return !r.already;
    }
    if (a.kind === "journey" && answer.type !== "did") {
      if (!asksOffice(facts)) return false;
      // The ticket's row first, as the app does.
      const leg = facts.what === "noRide" ? await lockedLeg(tx, String(facts.legId)) : null;
      const [row] = await tx.$queryRaw<{ state: string }[]>`SELECT "state" FROM "alerts" WHERE "id" = ${a.id}::uuid FOR UPDATE`;
      if (row?.state !== "open") return false;
      const note = noteKeyOf(facts);
      if (note) await tx.visitNote.upsert({ where: { key: note }, create: { key: note, answer: "no", byId: loginId(d), at: now }, update: { answer: "no", byId: loginId(d), at: now } });
      else if (!leg || leg.cancelledAt || leg.landedAt) return "tooLate";
      else {
        await tx.tripLeg.update({ where: { id: leg.id }, data: { rideState: "no", version: { increment: 1 } } });
        if (leg.trip) await tx.trip.update({ where: { id: leg.trip.id }, data: { version: { increment: 1 } } });
        await endLinks(tx, leg.id, ["fill"]);
        await audit(tx, d.actor, d.via, { action: "ticket.ride", ...legEntity(leg), summary: `${legName(leg)}: no vehicle needed there`, before: { ride: leg.rideState }, after: { ride: "no" } });
      }
    }

    const file = a.kind === "fileStuck" || a.kind === "fileStill";
    if (file) {
      // The work row first, as the app does; then this alert is read again under the lock.
      await tx.$queryRaw`SELECT "id" FROM "works" WHERE "id" = ${a.workId}::uuid FOR UPDATE`;
      const again = await tx.alert.findUnique({ where: { id: alertId }, select: { state: true } });
      if (again?.state !== "open") return false;
      if (answer.type === "moved") {
        const r = await moveFileIn(tx, d, { workId: a.workId!, was: String(facts.moveId), stageId: answer.stageId, day: today, spent: "", note: "" });
        return r.ok ? true : "tooLate";
      }
      if (answer.type === "later") {
        const w = await tx.work.findUnique({ where: { id: a.workId! }, select: { moves: { select: { id: true, onDay: true, createdAt: true, stage: { select: { id: true, name: true, alertDays: true, mark: true } }, ...MOVE_OFFICERS, extensions: { select: { days: true } } } } } });
        const hold = w ? holdOf(toMoves(w.moves), today, await electionPeriods()) : null;
        if (!hold || hold.move.id !== facts.moveId) return "tooLate";
        // "3 more days" counts from today, so the days already over are added too.
        const add = Math.max(0, hold.days - hold.limit) + answer.value;
        const r = await addHoldDaysIn(tx, d, a.workId!, hold.move.id, hold.move.added, add, answer.value);
        return r.ok ? true : "tooLate";
      }
    }

    const minutes = answer.type === "later" && unitOf(a.kind) === "minutes";
    const longer = minutes ? await lockForLonger(tx, a, d, now) : null;
    const [row] = await tx.$queryRaw<{ state: string }[]>`SELECT "state" FROM "alerts" WHERE "id" = ${a.id}::uuid FOR UPDATE`;
    if (row?.state !== "open") return false;
    const days = answer.type === "later" ? answer.value : answer.type === "no" || answer.type === "did" ? null : CALL_AGAIN_DAYS;
    const next = minutes ? new Date(now.getTime() + (answer as { value: number }).value * 60_000) : days === null ? null : at(addDaysKey(today, days), MORNING);
    if (longer && next) await longer(next);
    const said: Facts = { ...facts, ...(next && !minutes ? { until: istDateKey(next) } : {}) };
    await tx.alert.update({
      where: { id: a.id },
      data: { state: "answered", answer: answer.type, answerValue: answer.type === "later" ? answer.value : null, answeredAt: now, answeredById: loginId(d), answeredByPersonId: personId(d), answeredName: d.actor.name.slice(0, 200), answeredVia: d.via, facts: json(said) },
    });
    const ends = minutes ? (a.kind === "leftYet" ? a.expiresAt : new Date(Math.max(a.expiresAt.getTime(), next!.getTime() + ANSWER_FOR_MS))) : a.kind === "yearEnd" ? a.expiresAt : at(addDaysKey(today, (days ?? 0) + 14), MORNING);
    if (next && next < ends)
      await tx.alert.createMany({ data: [{ key: nextRound(a.key), kind: a.kind, programmeId: a.programmeId, workId: a.workId, fundId: a.fundId, todoId: a.todoId, facts: json({ ...withLate(facts, next), ...(a.kind === "arrivedYet" ? { waited: true, onTime: false } : {}) }), sendFrom: next, expiresAt: ends }], skipDuplicates: true });
    const what = { did: "done", left: "", arrived: "", moved: "", later: minutes ? `${(answer as { value: number }).value} more minutes` : `${days} more days`, call: "will call", pa: "the PA will see to it", no: a.kind === "journey" ? "not needed" : "not now", landed: "" }[answer.type];
    await audit(tx, d.actor, d.via, {
      action: `alert.${answer.type}`,
      entityType: a.programmeId ? "programme" : a.workId ? "work" : a.fundId ? "fund" : "alert",
      entityId: a.programmeId ?? a.workId ?? a.fundId ?? a.id,
      summary: `${a.kind === "leftYet" ? "Left yet?" : a.kind === "arrivedYet" ? "Arrived?" : a.kind === "overYet" ? "Left from there?" : a.kind === "fileStill" ? "File still not moved" : a.kind === "lastDate" ? "Date near" : a.kind === "yearEnd" ? "Year ending" : a.kind === "onTheWay" ? "Works on the way" : a.kind === "journey" ? (answer.type === "did" ? "Web check-in" : "Tickets") : a.kind === "followUp" ? "Follow-up" : a.kind === "landedYet" ? "Landed?" : "Work finished"}: ${what}`,
      after: { answer: answer.type, ...(next ? { askAgain: next.toISOString() } : {}) },
    });
    return true;
  });

  const a = await prisma.alert.findUnique({ where: { id: alertId } });
  if (!a) return { ok: false, why: "gone", name: null };
  if (ok === true) return { ok: true, answered: await answeredOf(a) };
  if (a.state === "answered") return { ok: false, why: "answered", name: await answeredBy(a) };
  return { ok: false, why: ok === false ? "settled" : ok, name: null };
}

/** "Seen": it is taken off the list in the app, for everybody. It stays open, so who has not got the message yet still gets it. */
export async function seenAlert(d: Doer, id: string, now = new Date()): Promise<"seen" | "settled"> {
  return prisma.$transaction(async (tx) => {
    const a = await tx.alert.findUnique({ where: { id }, select: { kind: true, facts: true, programmeId: true, workId: true, fundId: true } });
    if (!a || !isInfo(a.kind, factsOf(a.facts))) return "settled";
    const { count } = await tx.alert.updateMany({ where: { id, state: "open", seenAt: null }, data: { seenAt: now } });
    if (count) await audit(tx, d.actor, d.via, { action: "alert.seen", entityType: a.programmeId ? "programme" : a.workId ? "work" : a.fundId ? "fund" : "alert", entityId: a.programmeId ?? a.workId ?? a.fundId ?? id, summary: "Good to know: seen" });
    return count ? "seen" : "settled";
  });
}

/** The open alerts for ഇന്ന് (every login sees the same, but for those of a private programme: alert-cards.ts). "Arrived?" stands there as soon as they have left: they may be early. */
export async function openAlerts(now: Date) {
  const rows = await prisma.alert.findMany({ where: { state: "open", seenAt: null, expiresAt: { gt: now }, kind: { notIn: ["weekly", "promise", "taskDone", "daySheet", "greeting"] }, OR: [{ sendFrom: { lte: now } }, { kind: "arrivedYet" }] }, orderBy: { sendFrom: "asc" }, take: 30, select: { id: true, kind: true, programmeId: true, workId: true, fundId: true, sendFrom: true, facts: true } });
  // A paper is on this list in its last week only; until then Telegram has said it.
  const known = rows.flatMap((r) => (isSentKind(r.kind) && !(r.kind === "paperEnds" && factsOf(r.facts).level !== PAPER_DAYS[1]) && !(r.kind === "journey" && forBase(factsOf(r.facts))) ? [{ ...r, kind: r.kind as SentKind, facts: factsOf(r.facts) }] : []));
  // What cannot wait stands first.
  return known.sort((a, b) => Number(ON_THE_SPOT.has(b.kind)) - Number(ON_THE_SPOT.has(a.kind)) || Number(AT_ONCE.has(b.kind)) - Number(AT_ONCE.has(a.kind)));
}
