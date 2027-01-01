import "server-only";
import type { Dictionary } from "@/i18n/dictionaries/en";
import type { Locale } from "@/i18n/locale";
import { cardTitle } from "@/lib/card-words";
import { prisma } from "@/lib/db";
import type { Honorific } from "@/lib/honorific";
import { isSolemn, legToTell, mascotView, type MascotFacts, type MascotView, type MascotWho } from "@/lib/mascot";
import { urgentOf } from "@/lib/mascot-urgent";
import type { Eyes } from "@/lib/private";
import { leftForStation } from "@/lib/journey-due";
import { byRailOrAir } from "@/lib/journey-rules";
import { thereAt } from "@/lib/trip-break";
import { addDaysKey, istDateKey, istHour } from "@/lib/time";
import { breakName } from "@/lib/way-words";
import { alertLimits } from "@/server/alerts";
import { legsOfDay, type DayLeg } from "@/server/journeys";
import { mascotWho } from "@/server/mascot";
import { getMember } from "@/server/member";
import { onWayTo } from "@/server/on-way-here";
import { eyesOf } from "@/server/private";
import { dayAnalysis } from "@/server/programme-plan";
import { cardsOfDay, programmeFull, type ProgrammeCard } from "@/server/programmes";
import { tripView } from "@/server/trips";
import { withFullVoice } from "@/server/voice-lines";

// What the mascot goes by, read for the dashboard and, where something cannot wait, for every other page.

/** A flight or train so soon after an evening is told that evening. */
const EARLY_MS = 10 * 3_600_000;
/** The flights and trains of the day that are not over. */
export const legsAhead = async (today: string, now: Date) => (await legsOfDay(today, now)).filter((l) => l.state !== "off" && l.state !== "landed" && !l.forNothing);

const hm = (d: Date) => new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);

/** The programme on now or next today, and how far they are with it: one reading for the card and the mascot. */
export async function nextNow({ list, today, now, eyes }: { eyes: Eyes; list: ProgrammeCard[]; today: string; now: Date }) {
  // In the order of being there: the asked time counts before the official start.
  const due = (p: ProgrammeCard) => `${p.date} ${p.reach ?? p.start}`;
  const live = list.filter((p) => p.stored === "planned" && (p.status === "next" || p.status === "now")).sort((a, b) => due(a).localeCompare(due(b)));
  const begun = live.find((p) => p.date === today && (p.reach ?? p.start) <= hm(now));
  const next = begun ?? live[0];
  if (!next) return null;
  const [full, day, trip] = await Promise.all([programmeFull(next.id, now, eyes), dayAnalysis(prisma, today), tripView(next.id, now)]);
  const leave = trip?.leaveBy ?? null;
  // Left and not there: on the way until the road and the breaks are over, also past the time to be there.
  const left0 = next.date === today && !next.hidden && !trip?.arrivedAt ? next.left : null;
  const pause = left0 && trip?.pause?.until && trip.pause.until > now ? trip.pause : null;
  const there = left0 && trip?.minutes ? thereAt(left0, trip.minutes, trip.pause?.taken) : null;
  const going = !!left0 && (!!pause || !begun || (there !== null && now < there));
  const on = going ? undefined : begun;
  const late = there && there > next.due ? Math.floor((there.getTime() - next.due.getTime()) / 60_000) : 0;
  const far = going && trip ? await onWayTo(next.id, trip, now) : null;
  return { next, full, day, trip, leave, pause, there, going, on, late, far };
}
export type NextNow = Awaited<ReturnType<typeof nextNow>>;

/** What the mascot goes by: only what this login sees on the page anyway. */
function mascotFacts({ s, list, tomorrow, leg, goesTo, today, now, t }: { s: NextNow; list: ProgrammeCard[]; tomorrow: ProgrammeCard[]; leg?: DayLeg; goesTo: string | null; today: string; now: Date; t: Dictionary }): MascotFacts {
  const first = tomorrow.find((p) => p.stored === "planned");
  const open = s && !s.next.hidden ? s : null;
  return {
    now,
    total: list.filter((p) => p.status !== "no" && p.status !== "put").length,
    after: list.filter((p) => p.status === "next" && p.id !== s?.next.id).length,
    next: s ? { title: cardTitle(t, s.next), kind: s.next.kind, hidden: s.next.hidden, due: s.next.hidden ? new Date(s.next.span[0]) : s.next.due, end: new Date(s.next.span[1]) } : null,
    on: !!s?.on,
    arrived: !!open?.trip?.arrivedAt,
    going: !!open?.going,
    pause: open?.pause ? { until: open.pause.until!, name: breakName(t, open.pause) } : null,
    // As on the card: a time that is over is not said.
    there: open?.there && open.there > now ? open.there : null,
    late: open?.late ?? 0,
    km: open?.far?.left ? open.far.left.km : null,
    // With a flight or train to it the time to leave by road means nothing: what is said of that one counts.
    leave: open && open.next.date === today && !open.trip?.departedAt && !open.trip?.arrivedAt && !open.trip?.legs.some((l) => l.departsAt <= now || (byRailOrAir(l.mode) && l.departsAt < open.next.due)) ? open.leave : null,
    leg: leg ? { mode: leg.mode, from: leg.from, to: leg.to, state: leg.state, departsAt: leg.departsAt, arrivesAt: leg.arrivesAt, title: goesTo, leaveBy: leg.before?.leaveBy ?? null, // The car from home fetches them: arranged, as the row of the day says it.
      ride: leg.after?.home ? "ready" : (leg.after?.ride ?? null), driver: leg.after?.home ?? leg.after?.driver ?? null } : null,
    grief: list.some((p) => !p.hidden && p.status !== "no" && p.status !== "put" && isSolemn(p.title)),
    tomorrow: first ? { start: first.hidden ? first.start : (first.reach ?? first.start), hidden: first.hidden, kind: first.kind, title: cardTitle(t, first) } : null,
  };
}

/** The facts and the reader, from what the page has read already. */
export async function mascotReads({ user, member, locale, t, s, list, tomorrow, legs, today, now }: { user: { id: string; name: string; isMember: boolean }; member: { name: string; honorific: Honorific }; locale: Locale; t: Dictionary; s: NextNow; list: ProgrammeCard[]; tomorrow: ProgrammeCard[]; legs: DayLeg[]; today: string; now: Date }): Promise<{ facts: MascotFacts; who: MascotWho; leg?: DayLeg }> {
  // In the evening the flight of the early morning counts too.
  const early = legs.length || istHour(now) < 18 ? [] : (await legsOfDay(addDaysKey(today, 1), now)).filter((l) => l.state === "ahead" && !l.forNothing && l.departsAt.getTime() - now.getTime() < EARLY_MS);
  const leg = legToTell(legs.length ? legs : early);
  const who = await mascotWho({ user, member, locale, next: s && !s.next.hidden ? s.next : null, legId: leg?.id ?? null, now });
  return { facts: mascotFacts({ s, list, tomorrow, leg, goesTo: who.goesTo, today, now, t }), who, leg };
}

export interface MascotUrgent {
  /** The same as long as it is the same matter: told once on a device. */
  key: string;
  href: string;
  view: MascotView;
}

/** Have they left for this flight or train? As in the messages (journey-alerts.ts): on the way there by the mark of the trip, on a way back by when they left the programme. */
async function goneFor(leg: DayLeg, leaveBy: Date, who: MascotWho, post: string): Promise<boolean> {
  const row = await prisma.tripLeg.findUnique({ where: { id: leg.id }, select: { trip: { select: { departedAt: true, arrivedAt: true, programme: { select: { startsAt: true, reachAt: true, overAt: true } } } } } });
  const p = row?.trip?.programme;
  if (p && leg.departsAt < (p.reachAt ?? p.startsAt)) return !!(row.trip!.departedAt ?? row.trip!.arrivedAt);
  // Nobody can mark that they left for one on the way back or without a programme: a driver may be on the road with them by now.
  return who.drives || (!!p && leftForStation(p.overAt, leaveBy, (await alertLimits(post)).lead));
}

/** What cannot wait, for any page of the app; null: nothing. Only what this login sees on its dashboard too. */
export async function mascotUrgent({ user, locale, t, now }: { user: { id: string; role: string }; locale: Locale; t: Dictionary; now: Date }): Promise<MascotUrgent | null> {
  const [member, me, eyes] = await Promise.all([getMember(), prisma.user.findUniqueOrThrow({ where: { id: user.id }, select: { name: true, alertLabel: true, asksFirst: true } }), eyesOf(user.id)]);
  if (!member || me.asksFirst) return null;
  const today = istDateKey(now);
  const [list, legs] = await Promise.all([cardsOfDay(today, now, eyes), legsAhead(today, now)]);
  const s = await nextNow({ list, today, now, eyes });
  const { facts, who, leg } = await mascotReads({ user: { id: user.id, name: me.name, isMember: me.alertLabel === "executive" }, member, locale, t, s, list, tomorrow: [], legs, today, now });
  const u = urgentOf(facts, who, !!leg?.before?.leaveBy && (await goneFor(leg, leg.before.leaveBy, who, member.post)));
  if (!u) return null;
  const view = mascotView(u.facts, who, t);
  return {
    key: `${u.what}:${u.what === "leg" ? `${leg!.id}:${leg!.departsAt.getTime()}` : `${s!.next.id}:${s!.next.due.getTime()}`}:${u.band}`,
    href: u.what === "leg" ? `/tickets/${leg!.id}` : `/programmes/${s!.next.id}?tab=travel`,
    // Only what matters, and no jokes. Said while they sit in a programme, it is written only.
    view: await withFullVoice({ ...view, lines: view.lines.slice(0, view.main), acts: view.acts.slice(0, view.main), clips: view.clips.slice(0, view.main), full: view.full.slice(0, view.main), taps: [], tapClips: [], aloud: view.aloud && !facts.on }, locale, now, user.role !== "superadmin"),
  };
}
