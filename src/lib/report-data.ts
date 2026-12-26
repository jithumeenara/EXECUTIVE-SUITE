// What the four reports hold. Pure types, shared by the server reads (src/server/reports.ts), the
// page and the Excel file. There is no phone number, ticket number or note in any of them, and a
// private programme (kind "private") is in none of them, not even as a count.
import type { Paise } from "@/lib/fund-sums";

// ---- Day sheet ----

export interface DayLeg {
  mode: string;
  from: string;
  to: string;
  departs: { day: string; time: string };
  arrives: { day: string; time: string };
  /** Flight or train number and name (never the ticket / PNR). */
  carrier: string | null;
  /** Who picks up: a name only. */
  pickup: string | null;
}

export interface DayPerson {
  id: string;
  name: string;
  role: string;
}

export interface DayTrip {
  driver: DayPerson | null;
  /** "Innova (KL-02-AB-1234)" */
  vehicle: string | null;
  along: DayPerson[];
  /** The leaving time the office chose; empty when none was chosen. */
  leaveAt: string | null;
  km: number | null;
  minutes: number | null;
  left: string | null;
  arrived: string | null;
  legs: DayLeg[];
}

export type ShownStatus = "done" | "now" | "next" | "ask" | "no" | "put";

export interface DayProgramme {
  id: string;
  kind: string;
  title: string;
  start: string;
  /** The time asked for by the organisers; null = at the start. */
  reach: string | null;
  place: string | null;
  status: ShownStatus;
  /** Stored status: planned, attended, missed, cancelled or postponed. */
  stored: string;
  trip: DayTrip | null;
}

export interface DayPersonLine extends DayPerson {
  as: ("driver" | "along")[];
}

export interface DaySheetData {
  day: string;
  programmes: DayProgramme[];
  people: DayPersonLine[];
  /** More programmes than the sheet holds. */
  truncated: boolean;
}

// ---- Programmes ----

export const BUCKETS = ["attended", "upcoming", "unmarked", "missed", "cancelled", "postponed"] as const;
export type Bucket = (typeof BUCKETS)[number];

export interface ProgrammeRow {
  id: string;
  kind: string;
  title: string;
  status: string;
  invitation: string | null;
  startsAt: Date;
  reachAt?: Date | null;
  endsAt: Date;
  placeId: string | null;
  placeName: string | null;
}

export interface ProgrammeStats {
  total: number;
  byBucket: Record<Bucket, number>;
  byKind: { kind: string; total: number; attended: number }[];
  /** Different places with an attended programme. */
  places: number;
  topPlaces: { name: string; attended: number }[];
}

export interface ProgrammeListLine {
  day: string;
  start: string;
  /** The time asked for by the organisers; null = at the start. */
  reach: string | null;
  title: string;
  kind: string;
  place: string | null;
  bucket: Bucket;
}

export interface ProgrammesReportData {
  stats: ProgrammeStats;
  list: ProgrammeListLine[];
  /** Programmes beyond the list's limit (counted, not listed). */
  notListed: number;
  /** More programmes than one report counts: the counts cover the first ones only. */
  capped: boolean;
}

// ---- On time ----

export interface OnTimeLine {
  day: string;
  /** The time to be there, and when they were (HH:MM). */
  due: string;
  arrived: string | null;
  title: string;
  place: string | null;
  late: number | null;
  state: "onTime" | "late" | "unmarked";
}
export interface OnTimeReportData {
  onTime: number;
  late: number;
  unmarked: number;
  averageLate: number | null;
  list: OnTimeLine[];
  notListed: number;
}

// ---- Funds ----

export interface FundLine {
  limit: Paise | null;
  used: Paise;
  spent: Paise;
  needed: Paise;
  /** Negative: over the limit (shown as "over by", never as a minus figure). */
  balance: Paise | null;
}

export interface FundWorkLine {
  name: string;
  category: string;
  place: string | null;
  sanctioned: Paise;
  spent: Paise;
  stage: string | null;
  /** "closed" = bill passed; "held" = held longer than its limit; "running" otherwise. */
  state: "closed" | "held" | "running";
}

export interface FundReport {
  id: string;
  name: string;
  /** What the figures cover when that is not the year asked for: "2026-28", or "" for the whole term. */
  covers: string | null;
  figures: FundLine;
  categories: (FundLine & { name: string; works: number })[];
  works: FundWorkLine[];
  /** Works beyond the list's limit. */
  notListed: number;
}

export interface FundsReportData {
  /** The financial year the amounts that count by year are for. */
  fy: number;
  funds: FundReport[];
  /** Only with more than one fund: the total of all, from the same functions as the profile. */
  all: FundLine | null;
}

// ---- Telegram answer times ----

export interface AlertRow {
  kind: string;
  /** When the first delivery went out; null = never sent. */
  sentAt: Date | null;
  answeredAt: Date | null;
  answeredVia: string | null;
  state: string;
  programmeId: string | null;
  todoId: string | null;
}

export interface TimeStats {
  count: number;
  /** In minutes. */
  median: number | null;
  mean: number | null;
  fastest: number | null;
  slowest: number | null;
}

export interface AnswerStats {
  /** Alerts that ask for an answer and went out. */
  sent: number;
  answered: number;
  /** Still open. */
  waiting: number;
  /** Closed without an answer. */
  noAnswer: number;
  time: TimeStats;
  /** Answered within 5 minutes, 30 minutes, 2 hours, later. */
  within: { m5: number; m30: number; h2: number; later: number };
  byWay: { way: "telegram" | "app"; answered: number; median: number | null }[];
  byKind: { kind: string; sent: number; answered: number; median: number | null }[];
  /** Deliveries Telegram could not reach (no link, bot blocked, failed). */
  notReached: number;
}
