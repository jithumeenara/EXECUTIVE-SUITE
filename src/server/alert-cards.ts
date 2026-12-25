import "server-only";
import { alertWords } from "@/i18n/alert-messages";
import { fmt } from "@/i18n/format";
import type { Locale } from "@/i18n/locale";
import { alertText, alertTitle, daysWords, minutesWords, type Reader } from "@/lib/alert-text";
import type { Facts } from "@/lib/alert-due";
import { QUICK, type SentKind } from "@/lib/alerts";
import { readWayFacts } from "@/lib/on-the-way";
import { plainOf } from "@/lib/tg-html";
import { istDateKey } from "@/lib/time";
import { openAlerts } from "@/server/alerts";

// The open alerts as ഇന്ന് shows them: the same words as in Telegram, and the same answers.

export interface AlertCard {
  id: string;
  kind: SentKind;
  title: string;
  lines: string[];
  /** Where the work, fund or programme is. */
  link: { href: string; label: string } | null;
  /** The answers besides a later time. */
  answers: { type: "left" | "call" | "pa" | "no"; label: string }[];
  /** Works on the way: a stop at each can be added to the day. */
  visits: { href: string; label: string }[];
  later: { unit: "minutes" | "days"; values: { n: number; label: string }[] } | null;
}

/** The only work on the way, when there is just one. */
const one = (f: Facts) => {
  const works = readWayFacts(f);
  return works.length === 1 ? works[0].id : null;
};

export async function alertCards(now: Date, reader: Reader): Promise<AlertCard[]> {
  const w = alertWords(reader.locale as Locale);
  const today = istDateKey(now);
  return (await openAlerts(now)).map((a): AlertCard => {
    const file = a.kind === "fileStuck" || a.kind === "fileStill";
    const work = `/fund/work/${a.workId}`;
    const link =
      a.kind === "leftYet"
        ? { href: `/programmes/${a.programmeId}`, label: "" }
        : a.kind === "workDone"
          ? { href: `/programmes/new?work=${a.workId}`, label: w.buttons.addProgramme }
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
      // The first line is the title again.
      lines: plainOf(alertText(a.kind, a.facts, reader, today)).split("\n").slice(1),
      link,
      answers: [
        ...(a.kind === "leftYet" ? [{ type: "left" as const, label: w.buttons.left }] : []),
        ...(a.kind === "fileStill" ? [{ type: "call" as const, label: w.buttons.call }, { type: "pa" as const, label: w.buttons.pa }] : []),
        ...(a.kind === "workDone" ? [{ type: "no" as const, label: w.buttons.no }] : []),
        ...(a.kind === "onTheWay" ? [{ type: "no" as const, label: w.buttons.noVisit }] : []),
      ],
      visits: a.kind === "onTheWay" ? readWayFacts(a.facts).map((x, i, all) => ({ href: `/programmes/new?visit=${x.id}&date=${String(a.facts.day)}`, label: all.length === 1 ? w.buttons.visit : fmt(w.buttons.visitOf, { n: i + 1, work: x.name }) })) : [],
      later: quick ? { unit: quick.unit, values: quick.values.map((n) => ({ n, label: quick.unit === "minutes" ? minutesWords(n, w) : daysWords(n, w) })) } : null,
    };
  });
}
