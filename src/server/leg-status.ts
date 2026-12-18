import "server-only";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError } from "@/lib/authz-error";
import { TRAVEL_MODE } from "@/lib/labels";
import { formatTime } from "@/lib/time";

// A leg running late, or said to have arrived: the one place that records them, for the trip page and
// for the Telegram question "Arrived at the station?". Planned times never change; the day's check
// carries the delay to the legs and programmes after it (src/lib/leg-delay.ts, src/server/day-plan.ts).

export interface LegActor {
  /** Their account; null for staff without a login (their name stands in the audit line). */
  id: string | null;
  name: string;
  channel: "web" | "telegram";
  /** Throws when this person may not change this executive's trips. */
  check: (executiveId: string, journeyId: string) => Promise<void>;
}

/** The most a leg can be said to run late (two days). */
export const MAX_LEG_DELAY = 2880;

const LEG = { id: true, mode: true, reference: true, toPlace: true, departAt: true, arriveAt: true, delayMinutes: true, arrivedAt: true, journeyId: true, journey: { select: { executiveId: true, status: true } } } as const;

async function load(actor: LegActor, legId: string) {
  const leg = await prisma.journeySegment.findUnique({ where: { id: legId }, select: LEG });
  if (!leg) throw new AuthorizationError("This leg no longer exists.");
  await actor.check(leg.journey.executiveId, leg.journeyId);
  if (leg.journey.status === "CANCELLED") throw new AuthorizationError("This journey is cancelled.");
  return leg;
}

const name = (l: { mode: keyof typeof TRAVEL_MODE; reference: string | null; toPlace: string }) => `${TRAVEL_MODE[l.mode]}${l.reference ? ` ${l.reference}` : ""} to ${l.toPlace}`;
// An account is named by the audit row itself (and hidden where it must be); only staff without one by name.
const by = (a: LegActor) => (a.channel === "telegram" ? (a.id === null ? ` (${a.name}, Telegram)` : " (Telegram)") : a.id === null ? ` (${a.name})` : "");

/**
 * Said to have arrived. `at` null means now; "now" never replaces a time already there (a second tap),
 * a typed time does (a correction on the trip page).
 */
export async function recordLegArrived(actor: LegActor, legId: string, at: Date | null): Promise<{ result: "changed" | "already"; arrivedAt: Date }> {
  const leg = await load(actor, legId);
  if (at === null && leg.arrivedAt) return { result: "already", arrivedAt: leg.arrivedAt };
  const when = at ?? new Date();
  if (when < leg.departAt) throw new AuthorizationError(`It cannot arrive before it leaves (${formatTime(leg.departAt)}).`);
  if (when.getTime() > Date.now() + 5 * 60_000) throw new AuthorizationError("That time has not come yet.");
  return prisma.$transaction(async (tx) => {
    const res = await tx.journeySegment.updateMany({ where: { id: legId, ...(at === null ? { arrivedAt: null } : {}) }, data: { arrivedAt: when } });
    if (res.count === 0) {
      const now = await tx.journeySegment.findUnique({ where: { id: legId }, select: { arrivedAt: true } });
      return { result: "already" as const, arrivedAt: now?.arrivedAt ?? when };
    }
    await audit(tx, { actorId: actor.id, action: "segment.arrived", entityType: "journey", entityId: leg.journeyId, summary: `${name(leg)}: arrived ${formatTime(when)}${by(actor)}` });
    return { result: "changed" as const, arrivedAt: when };
  });
}

/**
 * How late a leg runs, in all. `was`: the delay the person saw, so two answers at the same moment
 * count once and an old page does not undo a newer one.
 */
export async function setLegDelay(actor: LegActor, legId: string, minutes: number, was: number, note: string | null = null): Promise<"changed" | "stale"> {
  if (!Number.isInteger(minutes) || minutes < 0 || minutes > MAX_LEG_DELAY) throw new AuthorizationError("Enter 0 to 2880 minutes.");
  const leg = await load(actor, legId);
  if (leg.arrivedAt) throw new AuthorizationError("This leg has already arrived.");
  if (leg.delayMinutes !== was) return "stale";
  if (minutes === was && (note ?? null) === null) return "changed";
  return prisma.$transaction(async (tx) => {
    const res = await tx.journeySegment.updateMany({ where: { id: legId, delayMinutes: was, arrivedAt: null }, data: { delayMinutes: minutes, delayNote: note } });
    if (res.count === 0) return "stale" as const;
    await audit(tx, {
      actorId: actor.id,
      action: "segment.delay",
      entityType: "journey",
      entityId: leg.journeyId,
      summary: `${name(leg)}: ${minutes === 0 ? "on time again" : `running ${minutes} min late, expected ${formatTime(new Date(leg.arriveAt.getTime() + minutes * 60_000))}`}${by(actor)}`,
    });
    return "changed" as const;
  });
}
