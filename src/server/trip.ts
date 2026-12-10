import "server-only";
import { prisma } from "@/lib/db";
import { USER_MANAGERS } from "@/lib/permissions";
import { roadKmBetween } from "@/lib/travel-estimate";

type DistanceSource = "journey" | "legs" | "estimate";

interface JourneyForDistance {
  distanceKm: number | null;
  segments: { mode: string; distanceKm: number | null }[];
  fromProgramme: { venue: { latitude: number | null; longitude: number | null } | null } | null;
  toProgramme: { venue: { latitude: number | null; longitude: number | null } | null } | null;
}

/** True when every leg is by road (a journey with no legs yet is treated as a car trip). */
export const isRoadOnly = (j: Pick<JourneyForDistance, "segments">) => j.segments.every((s) => s.mode === "ROAD_OWN_CAR" || s.mode === "ROAD_ARRANGED_CAR");

/** Road distance of a journey, best source first: entered for the journey, sum of legs, venue estimate. */
export function journeyDistance(j: JourneyForDistance): { km: number; source: DistanceSource } | null {
  if (j.distanceKm && j.distanceKm > 0) return { km: j.distanceKm, source: "journey" };
  if (j.segments.length > 0 && j.segments.every((s) => s.distanceKm && s.distanceKm > 0)) {
    return { km: Math.round(j.segments.reduce((sum, s) => sum + (s.distanceKm ?? 0), 0) * 10) / 10, source: "legs" };
  }
  const a = j.fromProgramme?.venue;
  const b = j.toProgramme?.venue;
  if (a?.latitude != null && a.longitude != null && b?.latitude != null && b.longitude != null) {
    return { km: Math.round(roadKmBetween({ latitude: a.latitude, longitude: a.longitude }, { latitude: b.latitude, longitude: b.longitude })), source: "estimate" };
  }
  return null;
}

export const DISTANCE_SOURCE_LABEL: Record<DistanceSource, string> = {
  journey: "entered for this journey",
  legs: "sum of the legs",
  estimate: "estimate from the venue positions",
};

/** People who get travel safety alerts for an executive: Global Admins, Admins (Lead PA) and that executive's PAs. */
export async function safetyAlertRecipients(executiveId: string): Promise<string[]> {
  const users = await prisma.user.findMany({
    where: { NOT: { banned: true }, OR: [{ role: { in: USER_MANAGERS } }, { paAssignments: { some: { executiveId } } }] },
    select: { id: true },
  });
  return users.map((u) => u.id);
}
