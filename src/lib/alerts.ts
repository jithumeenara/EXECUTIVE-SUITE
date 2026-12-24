// The nine alerts and who receives them (REBUILD.md section 7). Pure.
// Only the Global Admin changes the recipients. "Executive" and "PA" are delivery labels on a
// person, never extra rights.

export const ALERT_KEYS = ["fileStuck", "fileStill", "lastDate", "fundUsed", "yearEnd", "workDone", "weekly", "onTheWay", "leftYet"] as const;
export type AlertKey = (typeof ALERT_KEYS)[number];

export const AUDIENCES = ["executive", "pa", "along", "driver"] as const;
export type Audience = (typeof AUDIENCES)[number];
export type Recipients = Record<Audience, boolean>;

const BOTH: Recipients = { executive: true, pa: true, along: false, driver: false };

export const DEFAULT_RECIPIENTS: Record<AlertKey, Recipients> = {
  fileStuck: BOTH,
  fileStill: BOTH,
  lastDate: { executive: false, pa: true, along: false, driver: false },
  fundUsed: BOTH,
  yearEnd: BOTH,
  workDone: BOTH,
  weekly: BOTH,
  onTheWay: BOTH,
  leftYet: { executive: true, pa: true, along: true, driver: true },
};

export const isAlertKey = (v: unknown): v is AlertKey => typeof v === "string" && (ALERT_KEYS as readonly string[]).includes(v);
export const isAudience = (v: unknown): v is Audience => typeof v === "string" && (AUDIENCES as readonly string[]).includes(v);

/** Who receives this alert: what the Global Admin saved, else the default. */
export function recipientsFor(key: AlertKey, saved?: Recipients | null): Recipients {
  return { ...(saved ?? DEFAULT_RECIPIENTS[key]) };
}
