import "server-only";
import { alertWords } from "@/i18n/alert-messages";
import type { Locale } from "@/i18n/locale";
import { alertText, alertTitle, daysWords, minutesWords, paperPath, timeWords, journeyLink, journeyPath, noLabel, type Reader } from "@/lib/alert-text";
import type { Facts } from "@/lib/alert-due";
import { asksDone, isInfo, ON_THE_SPOT, QUICK, type SentKind } from "@/lib/alerts";
import { readWayFacts } from "@/lib/on-the-way";
import { asksOffice } from "@/lib/journey-due";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { officersOf } from "@/lib/officers";
import { plainOf } from "@/lib/tg-html";
import { istDateKey } from "@/lib/time";
import type { CurrentUser } from "@/lib/current-user";
import { openAlerts } from "@/server/alerts";
import { alertFor, factsFor } from "@/server/private";

// The open alerts as ഇന്ന് shows them: the same words as in Telegram, and the same answers.

export interface AlertCard {
  id: string;
  kind: SentKind;
  title: string;
  lines: string[];
  /** Where the work, fund or programme is. */
  link: { href: string; label: string } | null;
  /** The answers besides a later time. */
  answers: { type: "left" | "arrived" | "onTime" | "call" | "pa" | "no" | "landed" | "did" | "seen"; label: string }[];
  /** A time of one's own can be given for this. */
  clock: "left" | "arrived" | null;
  /** Not asked yet: when it will be ("9:50 AM"). */
  asksAt: string | null;
  /** To know only: under "Good to know", and not counted as waiting. */
  info: boolean;
  /** About this minute: a card of its own, first. */
  urgent: boolean;
  /** Who has the file now, to call at once: only in the app, never in Telegram. */
  calls: { id: string; name: string; phone: string }[];
  /** Works on the way: a stop at each can be added to the day. */
  visits: { id: string; day: string; name: string; at: string | null; until: string | null; after: string | null; before: string | null }[];
  later: { unit: "minutes" | "days"; values: { n: number; label: string }[] } | null;
}

/** The only work on the way, when there is just one. */
const one = (f: Facts) => {
  const works = readWayFacts(f);
  return works.length === 1 ? works[0].id : null;
};

export async function alertCards(now: Date, reader: Reader, seen: string, user: CurrentUser): Promise<AlertCard[]> {
  const w = alertWords(reader.locale as Locale);
  const today = istDateKey(now);
  const all = await openAlerts(now);
  // One of a private programme only for those who see it, or who were asked themselves.
  const mine = await Promise.all(all.map((a) => alertFor(user, a)));
  const open = await Promise.all(all.filter((_, i) => mine[i]).map(async (a) => ({ ...a, facts: await factsFor(a.facts, a.programmeId, { userId: user.id, personId: null }) })));
  const moves = open.flatMap((a) => (a.kind === "fileStuck" || a.kind === "fileStill") && a.facts.moveId ? [String(a.facts.moveId)] : []);
  const who = { select: { id: true, name: true, phoneSealed: true } } as const;
  const holders = new Map(
    (moves.length ? await prisma.workMove.findMany({ where: { id: { in: moves } }, select: { id: true, officer: who, officers: { orderBy: { position: "asc" }, select: { officer: who } } } }) : []).map((m) => [
      m.id,
      officersOf(m).flatMap((o) => {
        const phone = openField(o.phoneSealed, FIELD.officerPhone);
        return phone ? [{ id: o.id, name: o.name, phone }] : [];
      }),
    ]),
  );
  return open.map((a): AlertCard => {
    const waits = a.sendFrom > now;
    const file = a.kind === "fileStuck" || a.kind === "fileStill";
    const work = `/fund/work/${a.workId}`;
    const link =
      a.kind === "journey" || a.kind === "journeyNow" || a.kind === "landedYet"
        ? { href: journeyPath(a.facts), label: w.journey.links[journeyLink(a.facts)] }
        : a.facts.private && !a.facts.seen
        ? null
        : ON_THE_SPOT.has(a.kind) || a.kind === "runningLate"
        ? { href: `/programmes/${a.programmeId}`, label: ON_THE_SPOT.has(a.kind) ? "" : w.buttons.programme }
        : a.kind === "workDone"
          ? { href: `/programmes/new?work=${a.workId}`, label: w.buttons.addProgramme }
          : a.kind === "paperEnds"
            ? { href: paperPath(a.facts), label: w.buttons.papers }
          : a.kind === "yearEnd"
            ? { href: `/fund/work/new?fund=${a.fundId}`, label: w.buttons.addWork }
            : a.kind === "onTheWay"
              ? one(a.facts)
                ? { href: `/fund/work/${one(a.facts)}`, label: w.buttons.work }
                : { href: `/calendar/${String(a.facts.day)}`, label: w.buttons.works }
              : a.workId
                ? { href: work, label: file ? w.buttons.moved : w.buttons.work }
                : a.fundId
                  ? { href: `/fund?fund=${a.fundId}`, label: w.buttons.fund }
                  : null;
    const quick = QUICK[a.kind];
    return {
      id: a.id,
      kind: a.kind,
      title: alertTitle(a.kind, a.facts, reader),
      // The first line is the title again. The card keeps the usual words, without the greeting.
      lines: plainOf(alertText(a.kind, { ...a.facts, gc: null }, reader, today)).split("\n").slice(1),
      link,
      answers: [
        ...(a.kind === "leftYet" || a.kind === "overYet" ? [{ type: "left" as const, label: w.buttons.left }] : []),
        ...(a.kind === "arrivedYet" && a.facts.onTime && !waits ? [{ type: "onTime" as const, label: w.buttons.onTime }] : []),
        ...(a.kind === "arrivedYet" ? [{ type: "arrived" as const, label: w.buttons.arrived }] : []),
        ...(a.kind === "fileStill" ? [{ type: "call" as const, label: w.buttons.call }, { type: "pa" as const, label: w.buttons.pa }] : []),
        ...(a.kind === "workDone" ? [{ type: "no" as const, label: w.buttons.no }] : []),
        ...(a.kind === "journey" && asksOffice(a.facts) ? [{ type: "no" as const, label: noLabel(a.facts, w) }] : []),
        ...(a.kind === "landedYet" ? [{ type: "landed" as const, label: w.landedYet.button[a.facts.mode === "train" ? "train" : "flight"] }] : []),
        ...(a.kind === "onTheWay" ? [{ type: "no" as const, label: w.buttons.noVisit }] : []),
        ...(asksDone(a.kind, a.facts) ? [{ type: "did" as const, label: w.buttons.did }] : []),
        ...(isInfo(a.kind, a.facts) && a.kind !== "onTheWay" ? [{ type: "seen" as const, label: seen }] : []),
      ],
      visits: a.kind === "onTheWay" ? readWayFacts(a.facts).map((x) => ({ id: x.id, day: String(a.facts.day), name: x.name, at: x.at ?? null, until: x.until ?? null, after: x.after ?? null, before: x.before ?? null })) : [],
      clock: a.kind === "arrivedYet" ? "arrived" : a.kind === "leftYet" || a.kind === "overYet" ? "left" : null,
      calls: file ? (holders.get(String(a.facts.moveId)) ?? []) : [],
      asksAt: waits ? timeWords(a.sendFrom) : null,
      info: isInfo(a.kind, a.facts),
      urgent: ON_THE_SPOT.has(a.kind),
      later: quick && !waits ? { unit: quick.unit, values: quick.values.map((n) => ({ n, label: quick.unit === "minutes" ? minutesWords(n, w) : daysWords(n, w) })) } : null,
    };
  });
}
