import "server-only";
import { prisma } from "@/lib/db";
import { STAFF_ACCESS, staffRowsSeeingTrip, whoSeesJourney } from "@/server/programme-privacy";
import { fmt } from "@/i18n";
import { legTimes } from "@/lib/leg-delay";
import { STATION_ASK_HOURS, stationMay, stationDelay, stationDue, stationEscalationDue, stationKeyboard, stationTag, stationText, type StationVerb } from "@/lib/station-question";
import { MAX_LEG_DELAY } from "@/server/leg-status";
import { istDateKey, formatTime, parseDateKey } from "@/lib/time";
import { executiveIdsFor } from "@/server/visibility";
import { getTravelDefaults, getTwoFactorPolicy } from "@/server/system-settings";
import { claim, retryable, unreachable } from "@/server/reminders";
import { notify } from "@/server/notices";
import { recordAnswer } from "@/server/prompt-answers";
import { recordLegArrived, setLegDelay, type LegActor } from "@/server/leg-status";
import { telegramCall } from "@/server/telegram/api";
import { telegramRole } from "@/server/telegram/links";
import { staffChats, type StaffChat } from "@/server/telegram/staff-chats";
import { driversOfDay } from "@/server/day-drivers";
import { AuthorizationError } from "@/lib/authz-error";
import { b, esc } from "@/lib/tg-html";
import { accountLang, say, type TgLang } from "@/lib/tg-lang";
import { executiveLabel } from "@/lib/executive-label";

// "Arrived at the station / airport?" (src/lib/station-question.ts), run by the worker every minute.
// Asked of the people who are there: the driver who picks the executive up (a later road leg of the
// same trip), the staff put on that day, and the executive's own chat. Nobody of them on Telegram:
// the Primary PA is asked. No answer within the set minutes: the Lead PAs and the Primary PA get an
// alert. Keys in reminder_log:
//   station:<leg>:<expected tag>:<chat link>   one question for each expected arrival
//   station-esc:<leg>:<expected tag>           one alert
// A delay answer moves the expected arrival, so the question comes again at the new time.

const MS_MIN = 60_000;
const notBanned = { OR: [{ banned: false }, { banned: null }] };

interface DueLeg {
  id: string;
  mode: string;
  reference: string | null;
  toPlace: string;
  delayMinutes: number;
  arriveAt: Date;
  expectedArrive: Date;
  shift: number;
  journeyId: string;
  executive: { id: string; name: string; userId: string | null };
  /** Drivers of the road legs after this one. */
  pickupDrivers: string[];
  /** A trip to or from a private programme: the staff rows given it; null = not private. */
  seenBy: string[] | null;
}

async function openLegs(now: Date): Promise<DueLeg[]> {
  const d = await getTravelDefaults();
  const since = new Date(now.getTime() - (STATION_ASK_HOURS * 60 + MAX_LEG_DELAY) * MS_MIN);
  const legs = await prisma.journeySegment.findMany({
    where: { mode: { in: ["TRAIN", "FLIGHT"] }, arrivedAt: null, arriveAt: { gte: since, lte: now }, journey: { status: { not: "CANCELLED" }, executive: { active: true } } },
    select: {
      id: true,
      journey: {
        select: {
          id: true,
          executive: { select: { id: true, name: true, designation: true, userId: true } },
          fromProgramme: { select: STAFF_ACCESS },
          toProgramme: { select: STAFF_ACCESS },
          segments: { orderBy: { position: "asc" }, select: { id: true, mode: true, reference: true, toPlace: true, departAt: true, arriveAt: true, delayMinutes: true, arrivedAt: true, driverId: true } },
        },
      },
    },
  });
  const out: DueLeg[] = [];
  for (const l of legs) {
    const segs = l.journey.segments;
    const i = segs.findIndex((s) => s.id === l.id);
    const times = legTimes(segs, d)[i];
    const s = segs[i];
    if (!times || !s) continue;
    out.push({
      id: s.id,
      mode: s.mode,
      reference: s.reference,
      toPlace: s.toPlace,
      delayMinutes: s.delayMinutes,
      arriveAt: s.arriveAt,
      expectedArrive: times.expectedArrive,
      shift: times.shift,
      journeyId: l.journey.id,
      executive: l.journey.executive,
      seenBy: staffRowsSeeingTrip(l.journey),
      pickupDrivers: segs.slice(i + 1).filter((x) => x.mode === "ROAD_OWN_CAR" || x.mode === "ROAD_ARRANGED_CAR").flatMap((x) => (x.driverId ? [x.driverId] : [])),
    });
  }
  return out;
}

/** Staff ids with the executive at that moment: the day's people whose time covers it, and the driver of the day. */
async function staffWith(executiveId: string, at: Date): Promise<Set<string>> {
  const date = istDateKey(at);
  const [rows, drivers] = await Promise.all([
    prisma.dayPerson.findMany({ where: { executiveId, date: parseDateKey(date)!, driverId: { not: null } }, select: { driverId: true, startsAt: true, endsAt: true } }),
    driversOfDay(date, [executiveId]),
  ]);
  const ids = new Set(rows.filter((r) => (!r.startsAt || r.startsAt <= at) && (!r.endsAt || r.endsAt >= at)).map((r) => r.driverId!));
  const day = drivers.get(executiveId);
  if (day?.driver && !day.gone) ids.add(day.driver.id);
  return ids;
}

/** A staff chat that may answer for this leg: it is theirs to pick up, or they are with the executive. */
const staffMay = (who: StaffChat, leg: DueLeg, there: Set<string>) => stationMay(who, { executiveId: leg.executive.id, pickupDrivers: leg.pickupDrivers, seenBy: leg.seenBy }, there);

type Chat = { linkId: string; chatId: string; name: string; lang: TgLang };

async function askWhom(leg: DueLeg, chats: StaffChat[]): Promise<Chat[]> {
  const there = await staffWith(leg.executive.id, leg.expectedArrive);
  const staff = chats.filter((c) => staffMay(c, leg, there)).map((c) => ({ linkId: c.linkId, chatId: c.chatId, name: c.name, lang: c.lang }));
  const policy = await getTwoFactorPolicy();
  const own = leg.executive.userId ? await prisma.telegramLink.findUnique({ where: { userId: leg.executive.userId }, select: { id: true, chatId: true, user: { select: { name: true, role: true, banned: true, twoFactorEnabled: true, locale: true, telegramLanguage: true } } } }) : null;
  const exec = own && telegramRole(own.user, policy) ? [{ linkId: own.id, chatId: own.chatId, name: own.user.name, lang: accountLang(own.user) }] : [];
  const asked = [...staff, ...exec.filter((e) => !staff.some((s) => s.chatId === e.chatId))];
  if (asked.length > 0) return asked;
  // Nobody there is on Telegram: the Primary PA is asked.
  const primary = await prisma.executiveAssignment.findFirst({
    where: { executiveId: leg.executive.id, role: "PRIMARY", user: { ...notBanned, deletedAt: null, telegramLink: { isNot: null } } },
    select: { userId: true, user: { select: { name: true, role: true, banned: true, twoFactorEnabled: true, locale: true, telegramLanguage: true, telegramLink: { select: { id: true, chatId: true } } } } },
  });
  const link = primary?.user.telegramLink;
  // A trip to or from a private programme the Primary PA was not given: they are not asked.
  const sees = primary ? (await whoSeesJourney(leg.journeyId, [primary.userId])).length > 0 : false;
  return link && primary && sees && telegramRole(primary.user, policy) ? [{ linkId: link.id, chatId: link.chatId, name: primary.user.name, lang: accountLang(primary.user) }] : [];
}

const leaner = (leg: DueLeg) => ({ mode: leg.mode, reference: leg.reference, toPlace: leg.toPlace, executive: executiveLabel(leg.executive), expected: leg.expectedArrive, late: Math.max(0, leg.shift) });

/** Sends the questions that are due. Returns how many went out. */
export async function runStationQuestions(token: string | null, now = new Date()): Promise<number> {
  if (!token) return 0;
  const legs = (await openLegs(now)).filter((l) => stationDue({ ...l, arrivedAt: null, cancelled: false }, now));
  if (legs.length === 0) return 0;
  const chats = await staffChats();
  let sent = 0;
  for (const leg of legs) {
    for (const who of await askWhom(leg, chats)) {
      const key = `station:${leg.id}:${stationTag(leg.expectedArrive)}:${who.linkId}`;
      if (!(await claim(key, now))) continue;
      try {
        await telegramCall("sendMessage", { chat_id: who.chatId, text: stationText(leaner(leg), who.lang), reply_markup: stationKeyboard(leg.id, leg.expectedArrive, who.lang) }, { token });
        sent++;
      } catch (err) {
        console.error("Station question failed:", err instanceof Error ? err.message : err);
        if (retryable(err)) await prisma.reminderLog.deleteMany({ where: { key } }).catch(() => undefined);
        if (unreachable(err)) return sent;
      }
    }
  }
  return sent;
}

/** Nobody answered in time: the Lead PAs and the Primary PA get an alert, once for each expected arrival. */
export async function runStationEscalations(now = new Date()): Promise<number> {
  const { stationEscalateMinutes } = await getTravelDefaults();
  const legs = (await openLegs(now)).filter((l) => stationEscalationDue({ ...l, arrivedAt: null, cancelled: false }, now, stationEscalateMinutes));
  let told = 0;
  for (const leg of legs) {
    told += await prisma.$transaction(async (tx) => {
      const claimed = await tx.reminderLog.createMany({ data: [{ key: `station-esc:${leg.id}:${stationTag(leg.expectedArrive)}` }], skipDuplicates: true });
      if (claimed.count === 0) return 0;
      const [leads, primary] = await Promise.all([
        tx.user.findMany({ where: { role: "admin", deletedAt: null, ...notBanned }, select: { id: true } }),
        tx.executiveAssignment.findMany({ where: { executiveId: leg.executive.id, role: "PRIMARY", user: { deletedAt: null, ...notBanned } }, select: { userId: true } }),
      ]);
      // A trip to a private programme: only those who see it are told.
      return notify(tx, await whoSeesJourney(leg.journeyId, [...leads.map((u) => u.id), ...primary.map((a) => a.userId)], tx), {
        kind: "travel.station",
        severity: "critical",
        href: `/travel/${leg.journeyId}#leg-${leg.id}`,
        say: (t) => {
          const words = { executive: executiveLabel(leg.executive), place: leg.toPlace, time: formatTime(leg.expectedArrive), what: leg.mode === "FLIGHT" ? t.messages.station.flight : t.messages.station.train };
          return { title: fmt(t.messages.station.title, words), body: fmt(t.messages.station.body, words) };
        },
      });
    });
  }
  return told;
}

/** For the check script: the questions due now and who would be asked. */
export async function previewStationQuestions(now: Date) {
  const legs = (await openLegs(now)).filter((l) => stationDue({ ...l, arrivedAt: null, cancelled: false }, now));
  const chats = await staffChats();
  return Promise.all(legs.map(async (l) => ({ text: stationText(leaner(l)), to: (await askWhom(l, chats)).map((c) => c.name) })));
}

const ALREADY = "നേരത്തേ മറുപടി കിട്ടി · Already answered";
const NOT_YOURS = "ഇത് നിങ്ങളുടെ ചോദ്യമല്ല · Not your question";

/**
 * An answer to "Arrived?". `driverId`: a staff chat; `user`: an account's chat (the executive, or an
 * office account that sees them). The first answer counts: the button carries the expected arrival it
 * asked about, and any answer moves that on.
 */
export async function tapStation(
  who: { driverId: string } | { user: { id: string; name: string; role: string | null }; lang: TgLang },
  verb: StationVerb,
  segmentId: string,
  expected: Date,
  askedAt: Date | null,
): Promise<{ note: string; alert: boolean; text: string | null; notYours?: boolean }> {
  const leg = (await openLegs(new Date(Date.now() + 1))).find((l) => l.id === segmentId);
  if (!leg) return { note: ALREADY, alert: false, text: null };
  if (stationTag(leg.expectedArrive) !== stationTag(expected)) return { note: ALREADY, alert: false, text: null };
  let actor: LegActor;
  let person: { userId: string | null; driverId: string | null };
  let lang: TgLang = "both";
  if ("driverId" in who) {
    const [chat] = await staffChats(who.driverId);
    if (!chat || !staffMay(chat, leg, await staffWith(leg.executive.id, leg.expectedArrive))) return { note: NOT_YOURS, alert: true, text: null, notYours: true };
    lang = chat.lang;
    actor = { id: chat.userId, name: chat.name, channel: "telegram", check: async () => undefined };
    person = { userId: chat.userId, driverId: chat.driverId };
  } else {
    const ids = await executiveIdsFor(who.user as Parameters<typeof executiveIdsFor>[0]);
    const mine = leg.executive.userId === who.user.id || (who.user.role !== "staff" && (ids === null || ids.includes(leg.executive.id)) && (await whoSeesJourney(leg.journeyId, [who.user.id])).length > 0);
    if (!mine) return { note: NOT_YOURS, alert: true, text: null, notYours: true };
    actor = { id: who.user.id, name: who.user.name, channel: "telegram", check: async () => undefined };
    person = { userId: who.user.id, driverId: null };
    lang = who.lang;
  }
  try {
    if (verb === "in") {
      const r = await recordLegArrived(actor, segmentId, null);
      if (r.result === "already") return { note: ALREADY, alert: false, text: null };
    } else {
      const r = await setLegDelay(actor, segmentId, Math.min(MAX_LEG_DELAY, leg.delayMinutes + stationDelay(verb)), leg.delayMinutes);
      if (r === "stale") return { note: ALREADY, alert: false, text: null };
    }
  } catch (err) {
    if (!(err instanceof AuthorizationError)) console.error("Station answer failed:", err instanceof Error ? err.message : err);
    return { note: err instanceof AuthorizationError ? err.message.slice(0, 190) : "സേവ് ആയില്ല · Not saved", alert: true, text: null };
  }
  await recordAnswer({ kind: "station", askedAt, who: person, segmentId });
  const time = formatTime(new Date());
  const two = say(lang);
  const n = stationDelay(verb);
  const text =
    verb === "in"
      ? `✅ ${b(two(`${time}-ന് എത്തി`, `Arrived ${time}`))}\n📍 ${esc(leg.toPlace)}\n👤 ${esc(executiveLabel(leg.executive))} · ${esc(actor.name)}`
      : `⏳ ${b(two(`${n} മിനിറ്റ് കൂടി`, `${n} min more`))}\n📍 ${esc(leg.toPlace)}\n👤 ${esc(executiveLabel(leg.executive))} · ${esc(actor.name)}\n${two("വീണ്ടും ചോദിക്കും.", "We will ask again.")}`;
  return { note: two("സേവ് ചെയ്തു", "Saved"), alert: false, text };
}
