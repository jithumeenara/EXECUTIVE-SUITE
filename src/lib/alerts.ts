// The alerts and who receives them (REBUILD.md section 7). Pure.
// Only the Global Admin changes the recipients. "Executive" and "PA" are delivery labels on a
// person, never extra rights.

export const ALERT_KEYS = ["fileStuck", "fileStill", "lastDate", "fundUsed", "yearEnd", "workDone", "weekly", "onTheWay", "leftYet", "arrivedYet", "overYet", "taskDone", "daySheet", "paperEnds", "runningLate", "journey", "journeyNow", "landedYet"] as const;
export type AlertKey = (typeof ALERT_KEYS)[number];

export const AUDIENCES = ["executive", "pa", "along", "driver"] as const;
/** The day's schedule goes to these two and to people ticked by name. */
export const SHEET_AUDIENCES = ["executive", "pa"] as const;
export type Audience = (typeof AUDIENCES)[number];
/** Whom an alert can go to at all. */
export const audiencesOf = (key: AlertKey): readonly Audience[] => (key === "daySheet" || key === "journey" ? SHEET_AUDIENCES : AUDIENCES);
export type Recipients = Record<Audience, boolean>;

const BOTH: Recipients = { executive: true, pa: true, along: false, driver: false };
const EVERY: Recipients = { executive: true, pa: true, along: true, driver: true };

export const DEFAULT_RECIPIENTS: Record<AlertKey, Recipients> = {
  fileStuck: BOTH,
  fileStill: BOTH,
  lastDate: { executive: false, pa: true, along: false, driver: false },
  fundUsed: BOTH,
  yearEnd: BOTH,
  workDone: BOTH,
  weekly: BOTH,
  onTheWay: BOTH,
  leftYet: EVERY,
  arrivedYet: EVERY,
  overYet: EVERY,
  taskDone: BOTH,
  daySheet: BOTH,
  runningLate: EVERY,
  // Tickets, the vehicle there, web check-in: the office. The person in charge of an office gets that office's own.
  journey: { executive: false, pa: true, along: false, driver: false },
  journeyNow: EVERY,
  landedYet: { executive: true, pa: true, along: true, driver: false },
  // The driver concerned only, for a licence of their own or a vehicle they usually drive.
  paperEnds: { executive: false, pa: true, along: false, driver: true },
};

export const isAlertKey = (v: unknown): v is AlertKey => typeof v === "string" && (ALERT_KEYS as readonly string[]).includes(v);
export const isAudience = (v: unknown): v is Audience => typeof v === "string" && (AUDIENCES as readonly string[]).includes(v);

/** Who receives this alert: what the Global Admin saved, else the default. */
export function recipientsFor(key: AlertKey, saved?: Recipients | null): Recipients {
  return { ...(saved ?? DEFAULT_RECIPIENTS[key]) };
}

// ---- What is sent (phase 8) ----

/** The alerts, two reminders that go to one person or the PAs, and the word after "arrived" and "left". */
export const SENT_KINDS = [...ALERT_KEYS, "followUp", "promise", "greeting"] as const;
export type SentKind = (typeof SENT_KINDS)[number];
export const isSentKind = (v: unknown): v is SentKind => typeof v === "string" && (SENT_KINDS as readonly string[]).includes(v);

/** Sent at once; the rest join the one morning message. */
export const AT_ONCE: ReadonlySet<SentKind> = new Set(["fileStuck", "lastDate", "fundUsed", "leftYet", "arrivedYet", "overYet", "promise", "taskDone", "daySheet", "onTheWay", "runningLate", "journeyNow", "landedYet", "greeting"]);
/** Also sent as the app's own web push. */
export const PUSHED: ReadonlySet<SentKind> = new Set(["fileStuck", "lastDate", "leftYet", "arrivedYet", "overYet", "runningLate", "journeyNow", "landedYet"]);
/** About the minute itself: never held by quiet hours, never a line of a list, first in the app. */
export const ON_THE_SPOT: ReadonlySet<string> = new Set<SentKind>(["leftYet", "arrivedYet", "overYet", "landedYet"]);
/** Not held by quiet hours: the questions above, "running late", and a flight or train that leaves now or has a new time. */
export const NOW_OR_NEVER: ReadonlySet<string> = new Set<string>([...ON_THE_SPOT, "runningLate", "journeyNow"]);
/** Messages with a question: only these lose their buttons when it is settled. */
export const ASKS: ReadonlySet<string> = new Set<string>(["fileStuck", "fileStill", "lastDate", "yearEnd", "workDone", "onTheWay", "journey", "followUp", ...ON_THE_SPOT]);
const MINUTES = { unit: "minutes", values: [5, 10, 15, 20, 30, 60] } as const;
/** The morning message, and the first time of a day that anything counted in days is sent (IST). */
export const MORNING = "08:00";
/** The evening before a promise is due. */
export const EVENING = "18:00";

/** The quick times on the buttons, and the unit of "another time". */
export const QUICK: Partial<Record<SentKind, { unit: "minutes" | "days"; values: readonly number[] }>> = {
  fileStuck: { unit: "days", values: [3, 5, 7, 10, 15, 30] },
  fileStill: { unit: "days", values: [1, 3, 7] },
  lastDate: { unit: "days", values: [1, 2] },
  yearEnd: { unit: "days", values: [7, 15, 30] },
  workDone: { unit: "days", values: [1, 3, 7] },
  leftYet: MINUTES,
  arrivedYet: MINUTES,
  overYet: MINUTES,
  landedYet: MINUTES,
};

/** "HH:MM" as typed; `loose`: written without AM or PM, so both are possible. */
export interface Clock {
  clock: string;
  loose?: boolean;
}
/** `at`: another time than this minute; "due" = just when they had to be there; "now" = this minute, said after being asked when. */
export type MarkAt = Clock | "due" | "now";
/** To know, not to answer: the list in the app puts them apart, and "Seen" takes one off it (owner, 27 Dec 2026). */
const INFO: ReadonlySet<string> = new Set<SentKind>(["runningLate", "fundUsed", "paperEnds", "onTheWay", "lastDate", "yearEnd"]);
export const isInfo = (kind: string, facts: Record<string, unknown>) => INFO.has(kind) || (kind === "journeyNow" && facts.what === "newTime");
/** Answered with "Done" by whoever did it: the web check-in, and following up a work. */
export const asksDone = (kind: string, facts: Record<string, unknown>) => kind === "followUp" || (kind === "journey" && facts.what === "checkin");

export type AlertAnswer = { type: "did" } | { type: "left"; at?: Clock | "now" } | { type: "arrived"; at?: MarkAt } | { type: "later"; value: number } | { type: "moved"; stageId: string } | { type: "call" } | { type: "pa" } | { type: "no" } | { type: "landed" };

/** May this alert be answered like this? */
export function mayAnswer(kind: SentKind, a: AlertAnswer): boolean {
  switch (a.type) {
    case "left":
      return kind === "leftYet" || kind === "overYet";
    case "arrived":
      return kind === "arrivedYet";
    case "moved":
      return kind === "fileStuck" || kind === "fileStill";
    case "call":
    case "pa":
      return kind === "fileStill";
    case "no":
      return kind === "workDone" || kind === "onTheWay" || kind === "journey";
    case "did":
      return kind === "followUp" || kind === "journey";
    case "landed":
      return kind === "landedYet";
    case "later": {
      const q = QUICK[kind];
      return !!q && Number.isInteger(a.value) && a.value >= 1 && a.value <= (q.unit === "minutes" ? 720 : 365);
    }
  }
}

/** One question for each time to be there: another day or time asks anew. */
export const leftYetKey = (programmeId: string, due: Date) => `leftYet:${programmeId}:${due.toISOString().slice(0, 16)}`;

export const arrivedYetKey = (programmeId: string, due: Date) => `arrivedYet:${programmeId}:${due.toISOString().slice(0, 16)}`;
export const overYetKey = (programmeId: string, startsAt: Date) => `overYet:${programmeId}:${startsAt.toISOString().slice(0, 16)}`;
/** Asked again after somebody said "so much longer"? */
export const isLaterRound = (key: string) => /#\d+$/.test(key);

/** "fileStuck:x:0" → "fileStuck:x:0#1" → "…#2": the same question asked again later. */
export function nextRound(key: string): string {
  const m = /^(.*)#(\d+)$/.exec(key);
  return m ? `${m[1]}#${Number(m[2]) + 1}` : `${key}#1`;
}

/** What has to be still true for this alert (its rounds share it; the year's end, its months too). */
export function truthOf(key: string): string {
  const base = key.replace(/#\d+$/, "");
  return base.startsWith("yearEnd:") ? base.split(":").slice(0, 2).join(":") : base;
}
