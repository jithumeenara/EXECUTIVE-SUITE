import "server-only";
import { at, type Due } from "@/lib/alert-due";
import { packRows, readSheetTime, type SheetRow } from "@/lib/day-sheet";
import { istDateKey, istDayRange, toInputDateTime } from "@/lib/time";
import { dayWays } from "@/server/day-ways";
import { legsOfDay } from "@/server/journeys";
import { cardsBetween, cardsOfDay, type ProgrammeCard } from "@/server/programmes";
import { getSetting } from "@/server/system-settings";

// The whole day's schedule for the morning message and for whoever asks the bot. Who goes along is
// not said (owner, 25 Dec 2026). A private programme has no name and no place in it.

const HOURS_4 = 4 * 3_600_000;
const HOURS_2 = 2 * 3_600_000;

const off = new Set(["cancelled", "postponed"]);
/** "HH:MM", with its day in front when that is another one. */
const leaveOf = (d: Date, day: string) => toInputDateTime(d).slice(istDateKey(d) === day ? 11 : 0, 16);
const toRow = (c: ProgrammeCard, leave: Date | null = null): SheetRow => {
  const secret = c.kind === "private";
  return { start: c.start, reach: secret ? null : c.reach, leave: secret || !leave ? null : leaveOf(leave, c.date), title: secret ? null : c.title, place: secret ? null : c.place };
};

export async function sheetOfDay(day: string, now: Date): Promise<SheetRow[]> {
  const [cards, legs, ways] = await Promise.all([
    cardsOfDay(day, now),
    legsOfDay(day, now),
    // Without the ways the sheet is still right: only "leave by" is missing.
    dayWays(day).catch(() => new Map<string, { leaveBy: Date | null; name: string | null; from: string }>()),
  ]);
  const hm = (d: Date) => toInputDateTime(d).slice(11, 16);
  const travel = legs.flatMap((l): SheetRow[] =>
    l.leavesToday && l.state !== "off" && (l.mode === "flight" || l.mode === "train")
      ? [{ start: hm(l.departsAt), reach: null, leave: l.before?.leaveBy ? leaveOf(l.before.leaveBy, day) : null, title: `${l.from} → ${l.to}`, place: null, leg: { mode: l.mode, carrier: l.carrier, arrives: istDateKey(l.arrivesAt) === day ? hm(l.arrivesAt) : null } }]
      : [],
  );
  const rows = cards
    .filter((c) => c.date === day && !off.has(c.stored))
    .map((c) => {
      const w = ways.get(c.id);
      // After a private programme the time to leave would tell where that one was.
      return toRow(c, w && !(w.from === "programme" && w.name === null) ? w.leaveBy : null);
    });
  return [...rows, ...travel].sort((a, b) => a.start.localeCompare(b.start));
}

/** Every day of an IST month ("2026-12") with its programmes. */
export async function sheetOfMonth(month: string, now: Date): Promise<{ day: string; rows: SheetRow[] }[]> {
  const start = istDayRange(`${month}-01`).start;
  const [y, m] = month.split("-").map(Number);
  const next = m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, "0")}-01`;
  const days = new Map<string, SheetRow[]>();
  for (const c of await cardsBetween(start, istDayRange(next).start, now)) {
    if (off.has(c.stored) || !c.date.startsWith(month)) continue;
    days.set(c.date, [...(days.get(c.date) ?? []), toRow(c)]);
  }
  return [...days].sort(([a], [b]) => (a < b ? -1 : 1)).map(([day, rows]) => ({ day, rows }));
}

export const sheetTime = async () => readSheetTime(await getSetting("alerts.sheetTime"));

/** The one morning message with the day's schedule; also said when nothing is on it. */
export async function dueDaySheet(now: Date): Promise<Due | null> {
  const day = istDateKey(now);
  const from = at(day, await sheetTime());
  const until = new Date(Math.min(from.getTime() + HOURS_4, istDayRange(day).end.getTime() - 60_000));
  if (now < from || now >= until) return null;
  return { key: `daySheet:${day}`, kind: "daySheet", facts: { day, rows: packRows(await sheetOfDay(day, now)) }, sendFrom: from, expiresAt: until, fresh: now.getTime() < from.getTime() + HOURS_2 };
}
