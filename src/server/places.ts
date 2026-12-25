import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { coordsFromPlainText, keptLink, namedSpot, parseMapsLink, placeNameFromMapsText } from "@/lib/maps-link";
import { allowLookup, coordinatesFromMapsLink } from "@/server/maps-link";

// The place of a programme, from what was typed: a name, a Google Maps link or coordinates.
// A name is matched to a place of the same name (case and spaces aside), else a new place without
// a position is made. A link is read on the server (src/server/maps-link.ts); when it does not
// say the place for certain, nothing is filled in (REBUILD.md 13).

type Tx = Prisma.TransactionClient;

export type PlaceAnswer =
  | { ok: true; placeId: string | null }
  | { ok: false; say: "placeUnsure" | "placeLookupBusy" | "placeLookupFailed" };

const clean = (s: string) => s.trim().replace(/\s+/g, " ");
const NEAR = 0.0005; // about 50 m: the same pin

/** Looks the link up before the transaction (it may take a few seconds). */
export async function readPlace(text: string | null, userId: string): Promise<{ ok: true; found: Found | null } | { ok: false; say: Extract<PlaceAnswer, { ok: false }>["say"] }> {
  if (!text) return { ok: true, found: null };
  const named = namedSpot(text);
  if (named) return { ok: true, found: { name: clean(named.name).slice(0, 300), latitude: named.spot.lat, longitude: named.spot.lng, googlePlaceId: null, address: null, typed: true } };
  const isLink = parseMapsLink(text) !== null || coordsFromPlainText(text) !== null;
  if (!isLink) return { ok: true, found: { name: clean(text).slice(0, 300), latitude: null, longitude: null, googlePlaceId: null, address: null } };
  if (!allowLookup(userId)) return { ok: false, say: "placeLookupBusy" };
  const r = await coordinatesFromMapsLink(text);
  if (!r.ok) {
    // No key: a link that only names a place keeps that name, without a position.
    if (r.code === "API_KEY_MISSING" && r.place) return { ok: true, found: { name: clean(r.place).slice(0, 300), latitude: null, longitude: null, googlePlaceId: null, address: null } };
    return { ok: false, say: r.code === "NETWORK_ERROR" || r.code === "API_ERROR" ? "placeLookupFailed" : "placeUnsure" };
  }
  if (r.confidence === "low") return { ok: false, say: "placeUnsure" };
  const name = clean(r.name ?? placeNameFromMapsText(text) ?? r.address ?? `${r.latitude.toFixed(5)}, ${r.longitude.toFixed(5)}`).slice(0, 300);
  return { ok: true, found: { name, latitude: r.latitude, longitude: r.longitude, googlePlaceId: r.placeId, address: r.address, link: keptLink(text) } };
}

/**
 * The place of a programme from its two fields (owner, 25 Dec 2026): the name as people say it, and
 * below it a Google Maps link or the phone's position. The link is kept as pasted and a tap opens it.
 * It is also read for the position (for the way and the clash check); when it does not say it, the
 * link is kept all the same. `look: false`: no look-up at Google.
 */
export async function readNamedPlace(name: string | null, linkText: string, userId: string, look = true): Promise<{ ok: true; found: Found | null } | { ok: false; say: "linkInvalid" | "placeNameMissing" | Extract<PlaceAnswer, { ok: false }>["say"] }> {
  if (!linkText) return readPlace(name, userId);
  const spot = coordsFromPlainText(linkText);
  const link = spot ? null : keptLink(linkText);
  if (!spot && !link) return { ok: false, say: "linkInvalid" };
  // A link or a position pasted into the name field is no name.
  const typed = name && parseMapsLink(name) === null && coordsFromPlainText(name) === null ? clean(namedSpot(name)?.name ?? name).slice(0, 300) : null;
  const read = spot || look ? await readPlace(linkText, userId) : null;
  const at = read?.ok ? read.found : null;
  if (!typed) return at ? { ok: true, found: { ...at, link } } : { ok: false, say: "placeNameMissing" };
  return { ok: true, found: { name: typed, latitude: at?.latitude ?? null, longitude: at?.longitude ?? null, googlePlaceId: at?.googlePlaceId ?? null, address: at?.address ?? null, link, typed: true } };
}

export interface Found {
  name: string;
  latitude: number | null;
  longitude: number | null;
  googlePlaceId: string | null;
  address: string | null;
  /** The Google Maps link as pasted. */
  link?: string | null;
  /** The name was typed beside the position: a place close by with another name is not taken. */
  typed?: true;
}

/**
 * Only a place somebody of the office wrote is taken again. One an organiser sent in (updatedById
 * null) may have a wrong position: it stays with their invitation until the office edits it on the map.
 */
const OURS = { updatedById: { not: null } };
/** And one known from something that is not private: a private programme's place name must not appear on another one. */
const NOT_SECRET = { OR: [{ programmes: { some: { kind: { not: "private" } } } }, { tripsFrom: { some: { programme: { kind: { not: "private" } } } } }] };

/** The homes and offices are rows of their own: a programme never shares them, or the address would travel with it. */
const NOT_HOME = { base: { is: null } };
/** A room booked for a night is not taken for a private programme either, unless it is known already. */
const NOT_A_STAY = { OR: [{ nights: { none: {} } }, ...NOT_SECRET.OR] };

/**
 * The place row for what was found: the same Google place, the same pin, or the same name.
 * `forPrivate`: the programme is private itself, so it may share a private place.
 */
export async function placeRow(tx: Tx, found: Found | null, userId: string | null, forPrivate = false): Promise<string | null> {
  if (!found) return null;
  const { typed, ...data } = found;
  const open = { ...OURS, ...NOT_HOME, ...(forPrivate ? NOT_A_STAY : NOT_SECRET) };
  const sameName = typed ? { name: { equals: found.name, mode: "insensitive" as const } } : {};
  if (found.googlePlaceId) {
    const same = await tx.place.findFirst({ where: { googlePlaceId: found.googlePlaceId, ...sameName, ...open }, select: { id: true } });
    if (same) return same.id;
  }
  if (found.latitude !== null && found.longitude !== null) {
    const near = await tx.place.findFirst({
      where: { latitude: { gte: found.latitude - NEAR, lte: found.latitude + NEAR }, longitude: { gte: found.longitude - NEAR, lte: found.longitude + NEAR }, ...sameName, ...open },
      select: { id: true },
    });
    if (near) return near.id;
  } else if (found.link) {
    // A link without a known position: only the same link under the same name is the same place.
    const same = await tx.place.findFirst({ where: { link: found.link, name: { equals: found.name, mode: "insensitive" }, ...open }, select: { id: true } });
    if (same) return same.id;
  } else {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "places" WHERE lower("name") = lower(${found.name})
      AND "updatedById" IS NOT NULL
      AND NOT EXISTS (SELECT 1 FROM "member_bases" b WHERE b."placeId" = "places"."id")
      AND ((${forPrivate} AND NOT EXISTS (SELECT 1 FROM "night_stays" n WHERE n."placeId" = "places"."id")) OR EXISTS (SELECT 1 FROM "programmes" g WHERE g."placeId" = "places"."id" AND g."kind" <> 'private')
        OR EXISTS (SELECT 1 FROM "trips" t JOIN "programmes" g ON g."id" = t."programmeId" WHERE t."fromPlaceId" = "places"."id" AND g."kind" <> 'private'))
      ORDER BY ("latitude" IS NULL), ("link" IS NULL), "createdAt" LIMIT 1`;
    if (rows[0]) return rows[0].id;
  }
  const made = await tx.place.create({ data: { ...data, updatedById: userId }, select: { id: true } });
  return made.id;
}
