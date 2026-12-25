// A person's quiet hours (pure): minutes from midnight in IST. Inside them ordinary alerts wait for
// Telegram and push until the quiet ends (they stay in the bell at once); urgent ones always go.
// Nothing is lost by waiting. A channel turned off gets urgent alerts only.

const MS_MIN = 60_000;
const DAY_MIN = 24 * 60;
const IST_OFFSET_MIN = 330;

export interface QuietPrefs {
  quietFrom: number | null;
  quietUntil: number | null;
  telegram?: boolean;
  push?: boolean;
}

const istMinute = (d: Date) => Math.floor(((d.getTime() / MS_MIN + IST_OFFSET_MIN) % DAY_MIN + DAY_MIN) % DAY_MIN);

/** When the quiet hours that `now` falls in end; null when `now` is not in quiet hours. */
export function heldUntil(now: Date, p: QuietPrefs | null | undefined): Date | null {
  if (!p || p.quietFrom === null || p.quietUntil === null || p.quietFrom === p.quietUntil) return null;
  const m = istMinute(now);
  const { quietFrom: from, quietUntil: until } = p;
  const inside = from < until ? m >= from && m < until : m >= from || m < until;
  if (!inside) return null;
  const left = (until - m + DAY_MIN) % DAY_MIN;
  const start = Math.floor(now.getTime() / MS_MIN) * MS_MIN;
  return new Date(start + left * MS_MIN);
}

/** send now, wait for the quiet to end, or skip this channel (turned off). */
export function sendNow(severity: string, now: Date, p: QuietPrefs | null | undefined, channel: "telegram" | "push"): "send" | "wait" | "skip" {
  if (severity === "critical") return "send";
  if (p && p[channel] === false) return "skip";
  return heldUntil(now, p) ? "wait" : "send";
}

const hhmm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

export function quietLabel(p: Pick<QuietPrefs, "quietFrom" | "quietUntil">): string | null {
  return p.quietFrom === null || p.quietUntil === null || p.quietFrom === p.quietUntil ? null : `${hhmm(p.quietFrom)}–${hhmm(p.quietUntil)}`;
}

/** "22:00" → 1320; anything else → null. */
export function minuteOf(v: string): number | null {
  const m = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(v.trim());
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

export const timeOf = (m: number | null) => (m === null ? "" : hhmm(m));
