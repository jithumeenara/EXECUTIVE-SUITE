"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { MANAGERS, authorize } from "@/lib/authz";
import { AuthorizationError } from "@/lib/authz-error";
import { allowLookup, coordinatesFromMapsLink, type MapsErrorCode } from "@/server/maps-link";
import { isFollowableHost, type Confidence, type CoordinateSource } from "@/lib/maps-link";
import { errorState, formObject, optionalText, phone, requiredText, zodErrors, type FormState } from "@/lib/forms";

const coord = (min: number, max: number, label: string) =>
  z
    .string()
    .trim()
    .transform((v, ctx) => {
      if (v === "") return null;
      const n = Number(v);
      if (!Number.isFinite(n) || n < min || n > max) {
        ctx.addIssue({ code: "custom", message: `${label} must be between ${min} and ${max}.` });
        return z.NEVER;
      }
      return n;
    });

const VenueSchema = z.object({
  id: z.string().optional(),
  name: requiredText("Name", 160),
  address: optionalText(400),
  district: optionalText(80),
  state: optionalText(80),
  country: optionalText(80),
  // Google's place id, only as Google writes them (letters, digits, - and _).
  placeId: z
    .string()
    .trim()
    .max(255)
    .regex(/^[A-Za-z0-9_-]*$/)
    .transform((v) => v || null)
    .optional(),
  latitude: coord(-90, 90, "Latitude"),
  longitude: coord(-180, 180, "Longitude"),
  contactName: optionalText(120),
  contactPhone: phone,
  notes: optionalText(1000),
});

export async function saveVenue(_: FormState, formData: FormData): Promise<FormState> {
  let id: string | undefined;
  try {
    const user = await authorize(MANAGERS);
    const parsed = VenueSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id: existingId, ...data } = parsed.data;
    if ((data.latitude === null) !== (data.longitude === null)) {
      return { error: "Enter both latitude and longitude, or neither.", fieldErrors: { longitude: "Enter both or neither." } };
    }

    // Duplicate check (same name and district, case-insensitive).
    const duplicate = await prisma.venue.findFirst({
      where: {
        name: { equals: data.name, mode: "insensitive" },
        district: data.district ? { equals: data.district, mode: "insensitive" } : null,
        ...(existingId ? { id: { not: existingId } } : {}),
      },
    });
    if (duplicate) return { error: "A venue with this name already exists in this district.", fieldErrors: { name: "Already exists." } };

    id = await prisma.$transaction(async (tx) => {
      if (existingId) {
        await tx.venue.update({ where: { id: existingId }, data });
        await audit(tx, { actorId: user.id, action: "venue.update", entityType: "venue", entityId: existingId, summary: `Updated venue “${data.name}”` });
        return existingId;
      }
      const v = await tx.venue.create({ data });
      await audit(tx, { actorId: user.id, action: "venue.create", entityType: "venue", entityId: v.id, summary: `Created venue “${data.name}”` });
      return v.id;
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect(`/venues?saved=${id}`);
}

export async function deleteVenue(formData: FormData) {
  const user = await authorize(MANAGERS);
  const id = z.uuid().parse(formData.get("id"));
  await prisma.$transaction(async (tx) => {
    const v = await tx.venue.delete({ where: { id } });
    await audit(tx, { actorId: user.id, action: "venue.delete", entityType: "venue", entityId: id, summary: `Deleted venue “${v.name}” (programmes keep their data, venue cleared)` });
  });
  revalidatePath("/", "layout");
  redirect("/venues");
}

/** What the venue form gets back from a Google Maps link (no secrets, no raw replies). */
export type MapsLookup =
  | {
      ok: true;
      lat: string;
      lng: string;
      source: CoordinateSource;
      confidence: Confidence;
      /** Where the link led, only when it is a Google address (shown as a link). */
      resolvedUrl: string | null;
      name: string | null;
      address: string | null;
      country: string | null;
      state: string | null;
      district: string | null;
      placeId: string | null;
      note: string | null;
    }
  | { ok: false; code: MapsErrorCode | "RATE_LIMITED" | "FORBIDDEN" | "UNEXPECTED"; error: string; place: string | null };

/**
 * Venue form: the position from a pasted Google Maps link (full or short: share.google,
 * maps.app.goo.gl, goo.gl/maps) or plain coordinates. Reads only; nothing is saved until the form is.
 */
export async function findMapsCoordinates(link: unknown): Promise<MapsLookup> {
  try {
    const user = await authorize(MANAGERS);
    if (!allowLookup(user.id)) return { ok: false, code: "RATE_LIMITED", error: "Too many look-ups in a minute. Wait a moment, or enter the numbers yourself.", place: null };
    const parsed = z.string().trim().min(1, "Paste a Google Maps link or the coordinates first.").max(2000, "This link is too long.").safeParse(link);
    if (!parsed.success) return { ok: false, code: "INVALID_URL", error: parsed.error.issues[0]?.message ?? "Paste a Google Maps link or the coordinates first.", place: null };
    const r = await coordinatesFromMapsLink(parsed.data);
    if (!r.ok) return { ok: false, code: r.code, error: r.error, place: r.place };
    let shown: string | null = null;
    try {
      const u = new URL(r.resolvedUrl);
      if (u.protocol === "https:" && isFollowableHost(u.hostname)) shown = u.href;
    } catch {
      /* not shown */
    }
    return {
      ok: true,
      lat: String(r.latitude),
      lng: String(r.longitude),
      source: r.source,
      confidence: r.confidence,
      resolvedUrl: shown,
      name: r.name,
      address: r.address,
      ...r.region,
      placeId: r.placeId,
      note: r.outsideIndia
        ? "This point is outside India. Check that it is the right link."
        : r.source === "map_centre"
          ? "This link has no pin, only the centre of the map view, so it may be off. Drop a pin in Google Maps and share that link if you can."
          : r.source === "place_search"
            ? "Found by Google from the place name or address in the link. Check it is the right place."
            : null,
    };
  } catch (err) {
    const e = errorState(err);
    return { ok: false, code: err instanceof AuthorizationError ? "FORBIDDEN" : "UNEXPECTED", error: e.error ?? "Something went wrong. Please try again.", place: null };
  }
}
