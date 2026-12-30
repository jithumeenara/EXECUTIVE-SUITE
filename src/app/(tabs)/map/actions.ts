"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { coordsFromPlainText, parseMapsLink } from "@/lib/maps-link";
import { audit } from "@/server/audit";
import { guardedCars } from "@/server/guarded";
import { readPlace } from "@/server/places";

const Rows = z.array(z.object({ id: z.uuid(), updatedAt: z.iso.datetime() })).min(1).max(50);
const Input = z.object({ rows: z.string().max(5000), name: z.string().trim().min(1).max(300), link: z.string().trim().max(2000) });

/**
 * The name of a place and, from a pasted Google Maps link, its position: every programme there
 * follows at once. When the link does not say the place for certain, nothing is saved.
 */
export async function savePlace(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const p = Input.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid", ["name"]);
    let shown: z.infer<typeof Rows>;
    try {
      shown = Rows.parse(JSON.parse(p.data.rows));
    } catch {
      return refuse("invalid");
    }
    const { name, link } = p.data;
    let spot: { latitude: number; longitude: number; googlePlaceId: string | null; address: string | null; link: string | null } | null = null;
    if (link) {
      if (parseMapsLink(link) === null && coordsFromPlainText(link) === null) return refuse("placeUnsure", ["link"]);
      const r = await readPlace(link, user.id);
      if (!r.ok) return refuse(r.say, ["link"]);
      if (!r.found || r.found.latitude === null || r.found.longitude === null) return refuse("placeUnsure", ["link"]);
      spot = { latitude: r.found.latitude, longitude: r.found.longitude, googlePlaceId: r.found.googlePlaceId, address: r.found.address, link: r.found.link ?? null };
    }
    const ids = [...new Set(shown.map((x) => x.id))];
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string; name: string; latitude: number | null; longitude: number | null; updatedAt: Date }[]>`SELECT "id", "name", "latitude", "longitude", "updatedAt" FROM "places" WHERE "id" = ANY(${ids}::uuid[]) AND "removedAt" IS NULL AND EXISTS (SELECT 1 FROM "programmes" g WHERE g."placeId" = "places"."id" AND g."kind" <> 'private') ORDER BY "id" FOR UPDATE`;
      if (rows.length !== ids.length || rows.some((r) => !shown.some((x) => x.id === r.id && x.updatedAt === r.updatedAt.toISOString()))) return refuse("stale");
      // Only what was changed: the records of one spot may have several names. The first is the one shown.
      const first = rows.find((r) => r.id === shown[0].id)!;
      for (const r of rows) {
        const data = { ...(r.id === first.id && r.name !== name ? { name } : {}), ...(spot && (r.latitude !== spot.latitude || r.longitude !== spot.longitude) ? spot : {}) };
        if (!Object.keys(data).length) continue;
        await tx.place.update({ where: { id: r.id }, data: { ...data, updatedById: user.id } });
        await audit(tx, actorOf(user), "app", {
          action: "place.save",
          entityType: "place",
          entityId: r.id,
          summary: `Place ${"name" in data ? `${r.name} is now ${name}` : r.name}${"latitude" in data ? ", position set" : ""}`,
          before: { name: r.name, latitude: r.latitude, longitude: r.longitude },
          after: { name: "name" in data ? name : r.name, latitude: spot?.latitude ?? r.latitude, longitude: spot?.longitude ?? r.longitude },
        });
      }
      return done("saved");
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

/** Takes a place off the map and the list (DECISIONS 129). Its programmes keep it; typed again, it is a new place. */
export async function deletePlace(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    let shown: z.infer<typeof Rows>;
    try {
      shown = Rows.parse(JSON.parse(String(form.get("rows")).slice(0, 5000)));
    } catch {
      return refuse("invalid");
    }
    const ids = [...new Set(shown.map((x) => x.id))];
    return prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<{ id: string; name: string; updatedAt: Date; removedAt: Date | null }[]>`SELECT "id", "name", "updatedAt", "removedAt" FROM "places" WHERE "id" = ANY(${ids}::uuid[]) AND EXISTS (SELECT 1 FROM "programmes" g WHERE g."placeId" = "places"."id" AND g."kind" <> 'private') ORDER BY "id" FOR UPDATE`;
      if (rows.length === ids.length && rows.every((r) => r.removedAt)) return done("deleted");
      if (rows.length !== ids.length || rows.some((r) => r.removedAt || !shown.some((x) => x.id === r.id && x.updatedAt === r.updatedAt.toISOString()))) return refuse("stale");
      for (const r of rows) {
        await tx.place.update({ where: { id: r.id }, data: { removedAt: new Date() } });
        await audit(tx, actorOf(user), "app", { action: "place.remove", entityType: "place", entityId: r.id, summary: `Place taken off the map: ${r.name}`, before: { name: r.name } });
      }
      return done("deleted");
    });
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
