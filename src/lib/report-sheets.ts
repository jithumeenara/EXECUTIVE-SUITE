// The Excel file of each report: rows of text and numbers, in the person's language. Pure.
// A text that starts with = + - @ tab or return gets a ' in front, so that no program can read it
// as a formula even if the file is saved on as CSV. Numbers stay numbers. Money is whole rupees
// (paise / 100), the amount over a limit in a column of its own, never a minus figure.
import { kindName } from "@/lib/kinds";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { fmt } from "@/i18n/format";
import type { DaySheetData, FundLine, FundsReportData, AnswerStats, OnTimeReportData, ProgrammesReportData } from "@/lib/report-data";
import { GRACE_MIN } from "@/lib/on-time";
import { dayBucket } from "@/lib/report-stats";
import type { Sheet, Cell } from "@/lib/xlsx";

const FORMULA = /^[=+\-@\t\r]/;

/** A cell that no spreadsheet program reads as a formula. */
export function safeCell(v: Cell): Cell {
  return typeof v === "string" && FORMULA.test(v) ? `'${v}` : v;
}

const safe = (rows: Cell[][]): Cell[][] => rows.map((r) => r.map(safeCell));
const rupee = (p: number | null) => (p === null ? null : p / 100);
const dmy = (k: string) => k.split("-").reverse().join("/");

type Words = Dictionary["reports"];

/** Minutes in words: "under 1 min", "7 min", "1 hr 05 min". */
export function minutesWords(m: number | null, w: Pick<Words, "underMinute" | "min" | "hrMin">): string {
  if (m === null) return "";
  if (m < 1) return w.underMinute;
  const r = Math.round(m);
  return r < 60 ? fmt(w.min, { n: r }) : fmt(w.hrMin, { h: Math.floor(r / 60), m: String(r % 60).padStart(2, "0") });
}

export function daySheetSheets(d: DaySheetData, w: Words, t: Dictionary): Sheet[] {
  const role = (r: string) => (t.trip.roles as Record<string, string>)[r] ?? r;
  const kind = (k: string) => kindName(t, k);
  const mode = (m: string) => (t.trip.modes as Record<string, string>)[m] ?? m;
  return [
    {
      name: w.cards.day.title,
      widths: [10, 10, 34, 14, 26, 14, 24, 24, 12, 12],
      rows: safe([
        [w.cols.date, w.cols.start, w.cols.title, w.cols.type, w.cols.place, w.cols.status, w.cols.driver, w.cols.vehicle, w.cols.departed, w.cols.arrived],
        ...d.programmes.map((p) => [dmy(d.day), p.start, p.title, kind(p.kind), p.place, w.bucket[dayBucket(p)], p.trip?.driver?.name ?? "", p.trip?.vehicle ?? "", p.trip?.left ?? "", p.trip?.arrived ?? ""]),
      ]),
    },
    {
      name: w.sheetTravel,
      widths: [24, 12, 22, 22, 12, 12, 24, 20],
      rows: safe([
        [w.cols.programme, w.cols.type, w.cols.from, w.cols.to, w.cols.departs, w.cols.arrives, w.cols.number, w.cols.pickup],
        ...d.programmes.flatMap((p) => (p.trip?.legs ?? []).map((l) => [p.title, mode(l.mode), l.from, l.to, `${l.departs.day === d.day ? "" : `${dmy(l.departs.day)} `}${l.departs.time}`, `${l.arrives.day === d.day ? "" : `${dmy(l.arrives.day)} `}${l.arrives.time}`, l.carrier ?? "", l.pickup ?? ""])),
      ]),
    },
    {
      name: w.sheetPeople,
      widths: [28, 16, 22],
      rows: safe([[w.cols.name, w.cols.role, w.cols.as], ...d.people.map((p) => [p.name, role(p.role), p.as.map((a) => w.as[a]).join(", ")])]),
    },
  ];
}

export function programmesSheets(r: ProgrammesReportData, w: Words, t: Dictionary): Sheet[] {
  const kind = (k: string) => kindName(t, k);
  const s = r.stats;
  return [
    {
      name: w.cards.programmes.title,
      widths: [34, 12],
      rows: safe([
        [w.cols.item, w.cols.count],
        [w.total, s.total],
        ...(Object.keys(s.byBucket) as (keyof typeof s.byBucket)[]).map((b) => [w.bucket[b], s.byBucket[b]]),
        [w.placesAttended, s.places],
        ...s.byKind.flatMap((k) => [[`${kind(k.kind)}: ${w.total}`, k.total], [`${kind(k.kind)}: ${w.bucket.attended}`, k.attended]]),
        ...s.topPlaces.map((p) => [`${w.topPlaces}: ${p.name}`, p.attended]),
      ]),
    },
    {
      name: w.sheetList,
      widths: [10, 8, 8, 36, 14, 26, 14],
      rows: safe([
        [w.cols.date, w.cols.start, w.cols.reach, w.cols.title, w.cols.type, w.cols.place, w.cols.status],
        ...r.list.map((p) => [dmy(p.day), p.start, p.reach ?? "", p.title, kind(p.kind), p.place, w.bucket[p.bucket]]),
        ...(r.notListed > 0 ? [[fmt(w.notListed, { n: r.notListed })]] : []),
      ]),
    },
  ];
}

/** How late or early, in words. */
export const lateWords = (late: number, w: Words): string => (late > 0 ? fmt(w.lateBy, { n: minutesWords(late, w) }) : late < 0 ? fmt(w.earlyBy, { n: minutesWords(-late, w) }) : w.onTimeN);

export function onTimeSheets(r: OnTimeReportData, w: Words): Sheet[] {
  const state = { onTime: w.onTimeN, late: w.lateN, unmarked: w.unmarkedN };
  return [
    {
      name: w.cards.ontime.title,
      widths: [34, 14],
      rows: safe([[w.cols.item, w.cols.count], [w.onTimeN, r.onTime], [w.lateN, r.late], [w.unmarkedN, r.unmarked], [w.averageLate, r.averageLate === null ? "" : minutesWords(r.averageLate, w)], [fmt(w.onTimeRule, { n: GRACE_MIN })]]),
    },
    {
      name: w.sheetList,
      widths: [12, 14, 12, 36, 26, 14, 20],
      rows: safe([
        [w.cols.date, w.cols.due, w.cols.arrived, w.cols.title, w.cols.place, w.cols.late, w.cols.status],
        // Early is not a minus figure: 0 minutes late.
        ...r.list.map((p) => [dmy(p.day), p.due, p.arrived ?? "", p.title, p.place, p.late === null ? null : Math.max(0, p.late), state[p.state]]),
        ...(r.notListed > 0 ? [[fmt(w.notListed, { n: r.notListed })]] : []),
      ]),
    },
  ];
}

const fundCells = (f: FundLine): Cell[] => [rupee(f.limit), rupee(f.used), rupee(f.spent), rupee(f.needed), f.balance === null || f.balance < 0 ? null : rupee(f.balance), f.balance !== null && f.balance < 0 ? rupee(-f.balance) : null];

export function fundsSheets(r: FundsReportData, w: Words): Sheet[] {
  const head = [w.cols.limit, w.cols.used, w.cols.spent, w.cols.needed, w.cols.remaining, w.cols.overBy];
  return [
    {
      name: w.cards.funds.title,
      widths: [28, 16, 16, 16, 16, 16, 16],
      rows: safe([
        [w.cols.fund, ...head],
        ...r.funds.map((f) => [f.covers === null ? f.name : `${f.name} (${f.covers || w.wholeTerm})`, ...fundCells(f.figures)]),
        ...(r.all ? [[r.funds.some((f) => f.covers !== null) ? `${w.allFunds} *` : w.allFunds, ...fundCells(r.all)], ...(r.funds.some((f) => f.covers !== null) ? [[`* ${w.notAllYearly}`]] : [])] : []),
      ]),
    },
    {
      name: w.sheetCategories,
      widths: [28, 28, 16, 16, 16, 16, 16, 16, 10],
      rows: safe([
        [w.cols.fund, w.cols.category, ...head, w.cols.works],
        ...r.funds.flatMap((f) => f.categories.map((c) => [f.name, c.name, ...fundCells(c), c.works])),
      ]),
    },
    {
      name: w.sheetWorks,
      widths: [28, 28, 34, 22, 16, 16, 14],
      rows: safe([
        [w.cols.fund, w.cols.category, w.cols.work, w.cols.place, w.cols.sanctioned, w.cols.spent, w.cols.state],
        ...r.funds.flatMap((f) => [
          ...f.works.map((x) => [f.name, x.category, x.name, x.place, rupee(x.sanctioned), rupee(x.spent), x.stage ? `${w.workState[x.state]} · ${x.stage}` : w.workState[x.state]]),
          ...(f.notListed > 0 ? [[f.name, fmt(w.notListed, { n: f.notListed })]] : []),
        ]),
      ]),
    },
  ];
}

export function answersSheets(a: AnswerStats, w: Words, t: Dictionary): Sheet[] {
  const name = (k: string) => (t.alertsPage.names as Record<string, string>)[k] ?? k;
  const m = (x: number | null) => minutesWords(x, w);
  return [
    {
      name: w.cards.answers.title,
      widths: [34, 18],
      rows: safe([
        [w.cols.item, w.cols.count],
        [w.sent, a.sent],
        [w.answered, a.answered],
        [w.waiting, a.waiting],
        [w.noAnswer, a.noAnswer],
        [w.notReached, a.notReached],
        [w.usualTime, m(a.time.median)],
        [w.averageTime, m(a.time.mean)],
        [w.fastest, m(a.time.fastest)],
        [w.slowest, m(a.time.slowest)],
        [w.within5, a.within.m5],
        [w.within30, a.within.m30],
        [w.within2h, a.within.h2],
        [w.slower, a.within.later],
        ...a.byWay.map((x) => [`${w.way[x.way]}: ${w.answered}`, x.answered]),
        ...a.byWay.map((x) => [`${w.way[x.way]}: ${w.usualTime}`, m(x.median)]),
      ]),
    },
    {
      name: w.sheetByKind,
      widths: [34, 12, 12, 18],
      rows: safe([[w.cols.item, w.sent, w.answered, w.usualTime], ...a.byKind.map((k) => [name(k.kind), k.sent, k.answered, m(k.median)])]),
    },
  ];
}
