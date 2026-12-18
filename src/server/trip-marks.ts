import "server-only";
import { notify } from "@/server/notices";
import { prisma } from "@/lib/db";
import { whoSeesJourney } from "@/server/programme-privacy";
import { audit } from "@/lib/audit";
import { AuthorizationError } from "@/lib/authz-error";
import { JOURNEY_RECORD_LEAD_HOURS } from "@/lib/programme-timing";
import type { TripRefusalCode } from "@/lib/staff-message";
import type { TripEnd } from "@/lib/telegram-format";
import { formatTime, minutesBetween } from "@/lib/time";
import { fmt } from "@/i18n";
import { lengthText } from "@/lib/slot-text";
import { averageSpeedKmh } from "@/lib/travel-estimate";
import { getSpeedAlertKmh } from "@/server/system-settings";
import { isRoadOnly, journeyDistance, safetyAlertRecipients } from "@/server/trip";
import { executiveLabel } from "@/lib/executive-label";

// When a trip left and when it arrived. One place for the web (travel/actions.ts) and for the buttons
// in a driver's Telegram chat (telegram/staff-chats.ts): the same checks, the same speed alert, one
// audit entry. Who may mark is checked by the caller in `allowed`, against the journey read here.

/** A refused mark: the message is for the web, the code for Telegram's own words. */
export class TripRefusal extends AuthorizationError {
  constructor(
    readonly code: TripRefusalCode,
    message: string,
  ) {
    super(message);
  }
}

const readTrip = (id: string) =>
  prisma.journey.findUnique({
    where: { id },
    include: {
      segments: { orderBy: { position: "asc" }, select: { mode: true, distanceKm: true, driverId: true } },
      fromProgramme: { select: { venue: { select: { latitude: true, longitude: true } } } },
      toProgramme: { select: { venue: { select: { latitude: true, longitude: true } } } },
      executive: { select: { id: true, name: true, designation: true } },
    },
  });
export type MarkedTrip = NonNullable<Awaited<ReturnType<typeof readTrip>>>;

export type TripMark = { already: Date } | { at: Date; speed: number | null; tooFast: number | null };

export async function markTrip(input: {
  id: string;
  kind: TripEnd;
  /** A time that was typed in; null is "now", which never replaces a time already there. */
  at: Date | null;
  actorId: string | null;
  /** Who and where, when the audit entry's person does not say it ("Rahim, Telegram"). */
  via?: string;
  /** Throws when this person may not mark this end of the trip. */
  allowed: (j: MarkedTrip) => Promise<void> | void;
}): Promise<TripMark> {
  const { id, kind, at } = input;
  const now = new Date();
  const when = at ?? now;
  if (when.getTime() > now.getTime() + 2 * 60_000) throw new TripRefusal("early", "That time is in the future.");

  const j = await readTrip(id);
  if (!j) throw new TripRefusal("gone", "This journey no longer exists.");
  await input.allowed(j);
  if (j.status === "CANCELLED") throw new TripRefusal("cancelled", "This journey is cancelled.");
  const recorded = kind === "departed" ? j.actualDeparture : j.actualArrival;
  if (!at && recorded) return { already: recorded };
  if (when.getTime() < j.plannedDeparture.getTime() - JOURNEY_RECORD_LEAD_HOURS * 3600_000) throw new TripRefusal("early", "That time is long before the planned departure.");

  const departed = kind === "departed" ? when : j.actualDeparture;
  const arrived = kind === "arrived" ? when : j.actualArrival;
  if (kind === "arrived" && !departed) throw new TripRefusal("not-left", "Record the departure first.");
  if (departed && arrived && arrived <= departed) throw new TripRefusal("order", "Arrival must be after the departure.");

  const distance = isRoadOnly(j) ? journeyDistance(j) : null;
  const speed = arrived ? averageSpeedKmh(distance?.km, departed, arrived) : null;
  const limit = await getSpeedAlertKmh();
  const newlyFast = speed !== null && speed > limit && !(j.averageSpeedKmh !== null && j.averageSpeedKmh > limit);

  await prisma.$transaction(async (tx) => {
    // Only if nobody marked or cancelled it since it was read above.
    const res = await tx.journey.updateMany({
      where: { id, status: j.status, actualDeparture: j.actualDeparture, actualArrival: j.actualArrival },
      data: {
        actualDeparture: departed,
        actualArrival: arrived,
        averageSpeedKmh: speed,
        status: arrived ? "COMPLETED" : "IN_PROGRESS",
      },
    });
    if (res.count === 0) throw new TripRefusal("busy", "Someone changed this trip at the same moment. Reload the page and try again.");
    const trip = `${j.origin} → ${j.destination}`;
    const via = input.via ? ` (${input.via})` : "";
    await audit(tx, {
      actorId: input.actorId,
      action: kind === "departed" ? "journey.departed" : "journey.arrived",
      entityType: "journey",
      entityId: id,
      summary:
        kind === "departed"
          ? `Departed ${trip} at ${formatTime(when)}${via}`
          : `Arrived ${trip} at ${formatTime(when)}${speed !== null ? ` · average ${speed} km/h over ${distance!.km} km` : ""}${via}`,
      data: { at: when.toISOString(), ...(speed !== null ? { averageSpeedKmh: speed, distanceKm: distance!.km, distanceSource: distance!.source, limitKmh: limit } : {}) },
    });
    if (newlyFast && departed && arrived) {
      // Kept short: no addresses or route in the text (it may later be forwarded to Telegram).
      // A trip to a private programme: only those who see it are told.
      const recipients = await whoSeesJourney(id, await safetyAlertRecipients(j.executiveId), tx);
      const km = distance!.km;
      await notify(tx, recipients, {
        kind: "journey.speed",
        severity: "critical",
        href: `/travel/${id}`,
        say: (t, locale) => ({
          title: fmt(t.messages.speed.title, { speed: speed! }),
          body: fmt(t.messages.speed.body, { executive: executiveLabel(j.executive), km, time: lengthText(minutesBetween(departed, arrived), locale), limit }),
        }),
      });
    }
  });
  return { at: when, speed, tooFast: newlyFast ? limit : null };
}
