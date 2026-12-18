"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { fullWhere, shownWhere } from "@/server/programme-privacy";
import { audit } from "@/lib/audit";
import { AuthorizationError, MANAGERS, authorize, executiveFilter } from "@/lib/authz";
import { isActive } from "@/lib/conflicts";
import { MAX_KMH, leastKm, placePair, readBreak, readRoute, routeKey, shorterThanMap, teaKey, type Route } from "@/lib/day-gap";
import { errorState, uuid, type FormState } from "@/lib/forms";
import { oneLine } from "@/lib/schedule-alerts";
import { formatDuration } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";

const routeText = (r: Route | null) => (r ? [r.distanceKm !== null && `${r.distanceKm} km`, r.minutes !== null && formatDuration(r.minutes)].filter(Boolean).join(", ") : "the app's estimate");

/** Is there something to write? Not what is stored already, nor what the person left as it was shown. */
function changes(next: string, stored: string, shown: string, refusal: string): boolean {
  if (next === stored || next === shown) return false;
  if (stored !== shown) throw new AuthorizationError(refusal);
  return true;
}

/**
 * The time between two programmes of one executive: the road between their places as the PA typed it
 * (remembered for those two places, both ways) and a tea break after the first one. Official times are
 * never changed. Saving the same thing again changes nothing, what the person left alone stays as it is
 * now, and a change by somebody else since the popup was opened is never overwritten.
 */
export async function saveGap(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const t = (await getDictionary()).gap;
    const field = (name: string) => String(formData.get(name) ?? "");
    const [fromId, toId] = [uuid.safeParse(field("from")), uuid.safeParse(field("to"))];
    if (!fromId.success || !toId.success) return { error: t.changed };
    const select = { id: true, title: true, executiveId: true, venueId: true, status: true, officialStart: true, venue: { select: { name: true, latitude: true, longitude: true } } } as const;
    // Only what this person may see: a hidden programme gets the same answer as one that is gone.
    const found = await prisma.programme.findMany({ where: { id: { in: [fromId.data, toId.data] }, ...(await executiveFilter(user)), AND: [fullWhere(user)] }, select });
    const [from, to] = [fromId.data, toId.data].map((id) => found.find((p) => p.id === id));
    if (!from || !to || from.id === to.id || from.executiveId !== to.executiveId || from.officialStart > to.officialStart || !isActive(from) || !isActive(to)) return { error: t.changed };
    // A programme added between them meanwhile: this is no longer the time between two neighbours.
    const between = await prisma.programme.findFirst({ where: { executiveId: from.executiveId, officialStart: { gt: from.officialStart, lt: to.officialStart }, status: { notIn: ["CANCELLED", "POSTPONED"] }, AND: [shownWhere(user)] }, select: { id: true } });
    if (between) return { error: t.changed };

    const tea = readBreak(field("break"));
    if (tea === null) return { error: t.wrongBreak, fieldErrors: { break: t.wrongBreak } };
    const teaPlace = tea ? oneLine(field("breakPlace")).slice(0, 120) || null : null;

    // The road is in the form only when there is one to type (two places, no planned journey).
    let road: { pair: [string, string]; route: Route | null } | null = null;
    if (formData.has("places")) {
      // Typed for the places the page showed, never for another pair.
      if (!from.venueId || !to.venueId || from.venueId === to.venueId || field("places") !== placePair(from.venueId, to.venueId).join(" ")) return { error: t.changed };
      const read = readRoute(field("km"), field("hours"), field("minutes"));
      if ("wrong" in read) {
        const text = { km: t.wrongKm, time: t.wrongTime, speed: fmt(t.wrongSpeed, { speed: MAX_KMH }) }[read.wrong];
        return { error: text, fieldErrors: { [read.wrong === "km" ? "km" : "minutes"]: text } };
      }
      const [a, b] = [from.venue, to.venue].map((v) => (v && v.latitude !== null && v.longitude !== null ? { latitude: v.latitude, longitude: v.longitude } : null));
      // Only a figure that is new: one stored before the places got their pins can still stay.
      if (read.route && routeKey(read.route) !== field("roadWas") && a && b && shorterThanMap(read.route, a, b)) {
        const text = fmt(t.wrongMap, { km: Math.floor(leastKm(a, b)) });
        return { error: text, fieldErrors: { km: text } };
      }
      road = { pair: placePair(from.venueId, to.venueId), route: read.route };
    }

    await prisma.$transaction(async (tx) => {
      if (road) {
        const [venueAId, venueBId] = road.pair;
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`route:${venueAId}:${venueBId}`}, 0))`;
        const where = { venueAId_venueBId: { venueAId, venueBId } };
        const old = await tx.venueRoute.findUnique({ where, select: { distanceKm: true, minutes: true } });
        const { route } = road;
        if (changes(routeKey(route), routeKey(old), field("roadWas"), t.changed)) {
          if (route) await tx.venueRoute.upsert({ where, create: { venueAId, venueBId, ...route, updatedById: user.id }, update: { ...route, updatedById: user.id } });
          else await tx.venueRoute.deleteMany({ where: { venueAId, venueBId } });
          await audit(tx, {
            actorId: user.id,
            action: "route.update",
            entityType: "venue",
            entityId: from.venueId,
            summary: `Travel between “${from.venue?.name}” and “${to.venue?.name}”: ${routeText(route)} (before: ${routeText(old)})`,
            data: { venueAId, venueBId, before: old, after: route ? { ...route } : null },
          });
        }
      }
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`break:${from.id}`}, 0))`;
      const old = await tx.programmeBreak.findUnique({ where: { programmeId: from.id }, select: { minutes: true, place: true } });
      if (changes(teaKey(tea ? { minutes: tea, place: teaPlace } : null), teaKey(old), field("teaWas"), t.changed)) {
        if (tea) await tx.programmeBreak.upsert({ where: { programmeId: from.id }, create: { programmeId: from.id, minutes: tea, place: teaPlace, createdById: user.id }, update: { minutes: tea, place: teaPlace } });
        else await tx.programmeBreak.deleteMany({ where: { programmeId: from.id } });
        await audit(tx, {
          actorId: user.id,
          action: "programme.break",
          entityType: "programme",
          entityId: from.id,
          summary: tea ? `Tea break of ${formatDuration(tea)} after “${from.title}”${teaPlace ? ` at ${teaPlace}` : ""}` : `No tea break after “${from.title}”`,
          data: { before: old, after: tea ? { minutes: tea, place: teaPlace } : null },
        });
      }
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
