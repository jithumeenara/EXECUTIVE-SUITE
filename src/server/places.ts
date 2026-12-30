import "server-only";
import { sameText } from "@/lib/people";
import type { Prisma } from "@/generated/prisma/client";
import { coordsFromPlainText, keptLink, namedSpot, parseMapsLink, placeNameFromMapsText } from "@/lib/maps-link";
import { NO_EYES, type Eyes } from "@/lib/private";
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
export async function readPlace(text: string | null, userId: string): Promise<{ ok: true; found: Found | null; opens?: string } | { ok: false; say: Extract<PlaceAnswer, { ok: false }>["say"]; opens?: string; elsewhere?: boolean }> {
  if (!text) return { ok: true, found: null };
  const named = namedSpot(text);
  if (named) return { ok: true, found: { name: clean(named.name).slice(0, 300), latitude: named.spot.lat, longitude: named.spot.lng, googlePlaceId: null, address: null, typed: true } };
  const isLink = parseMapsLink(text) !== null || coordsFromPlainText(text) !== null;
  if (!isLink) return { ok: true, found: { name: clean(text).slice(0, 300), latitude: null, longitude: null, googlePlaceId: null, address: null } };
  if (!allowLookup(userId)) return { ok: false, say: "placeLookupBusy" };
  const r = await coordinatesFromMapsLink(text);
  if (!r.ok) {
    // No key: a link that only names a place keeps that name, without a position.
    if (r.code === "API_KEY_MISSING" && r.place) return { ok: true, found: { name: clean(r.place).slice(0, 300), latitude: null, longitude: null, googlePlaceId: null, address: null }, opens: r.resolvedUrl ?? undefined };
    return { ok: false, say: r.code === "NETWORK_ERROR" || r.code === "API_ERROR" ? "placeLookupFailed" : "placeUnsure", opens: r.resolvedUrl ?? undefined, elsewhere: r.code === "UNSUPPORTED_DOMAIN" };
  }
  if (r.confidence === "low") return { ok: false, say: "placeUnsure", opens: r.resolvedUrl };
  const name = clean(r.name ?? placeNameFromMapsText(text) ?? r.address ?? `${r.latitude.toFixed(5)}, ${r.longitude.toFixed(5)}`).slice(0, 300);
  return { ok: true, found: { name, latitude: r.latitude, longitude: r.longitude, googlePlaceId: r.placeId, address: r.address, link: keptLink(text) }, opens: r.resolvedUrl };
}

/**
 * The place of a programme from its two fields (owner, 25 Dec 2026): the name as people say it, and
 * below it a Google Maps link or the phone's position. The link is kept as pasted and a tap opens it.
 * It is also read for the position (for the way and the clash check); when it does not say it, the
 * link is kept all the same. `look: false`: no look-up at Google. `outside`: typed by an organiser. A
 * short link can lead to any website, so theirs is kept only as the map address it was seen to open.
 */
export async function readNamedPlace(name: string | null, linkText: string, userId: string, { look = true, outside = false }: { look?: boolean; outside?: boolean } = {}): Promise<{ ok: true; found: Found | null } | { ok: false; say: "linkInvalid" | "placeNameMissing" | Extract<PlaceAnswer, { ok: false }>["say"] }> {
  if (!linkText) return readPlace(name, userId);
  const spot = coordsFromPlainText(linkText);
  let link = spot ? null : keptLink(linkText);
  if (!spot && !link) return { ok: false, say: "linkInvalid" };
  // A link or a position pasted into the name field is no name.
  const typed = name && parseMapsLink(name) === null && coordsFromPlainText(name) === null ? clean(namedSpot(name)?.name ?? name).slice(0, 300) : null;
  const read = spot || look ? await readPlace(linkText, userId) : null;
  if (read && !read.ok && read.elsewhere) return { ok: false, say: "linkInvalid" };
  if (outside && link && parseMapsLink(link)?.short) link = read?.opens && parseMapsLink(read.opens)?.short === false ? keptLink(read.opens) : null;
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
const OURS = { updatedById: { not: null }, /** Deleted on the map (DECISIONS 129): the same name is a new place. */ removedAt: null };
/** And one known from something that is not private: a private programme's place name must not appear on another one. */
const NOT_SECRET = { OR: [{ programmes: { some: { kind: { not: "private" } } } }, { tripsFrom: { some: { programme: { kind: { not: "private" } } } } }] };

/** The homes and offices are rows of their own: a programme never shares them, or the address would travel with it. */
const NOT_HOME = { base: { is: null } };
/** A private one also shares the places of other private programmes this login sees; of the rest it takes nothing over, for that would tell of them. */
const mineToo = (eyes: Eyes) => {
  const seen = eyes.whole ? {} : { id: { in: [...eyes.ids] } };
  return { OR: [...NOT_SECRET.OR, { programmes: { some: seen } }, { tripsFrom: { some: { programme: seen } } }] };
};

/**
 * The place row for what was found: the same Google place, the same pin, or the same name.
 * `forPrivate`: the programme is private itself (what its maker sees, `eyesOf`), so it may share the place of another private one this login sees.
 */
export async function placeRow(tx: Tx, found: Found | null, userId: string | null, forPrivate: Eyes | null = null): Promise<string | null> {
  if (!found) return null;
  const { typed, ...data } = found;
  const eyes = forPrivate ?? NO_EYES;
  const seen = [...eyes.ids];
  const open = { ...OURS, ...NOT_HOME, ...(forPrivate ? mineToo(forPrivate) : NOT_SECRET) };
  // The link belongs to the place: another link is another place, and one without gets it (from the office).
  const fill = userId !== null && !forPrivate;
  const sameLink = found.link ? { AND: [{ OR: [{ link: found.link }, ...(fill ? [{ link: null }] : [])] }] } : {};
  const take = async (p: { id: string; link: string | null }) => {
    if (found.link && p.link === null) await tx.place.update({ where: { id: p.id }, data: { link: found.link, updatedById: userId } });
    return p.id;
  };
  const sameName = typed ? { name: sameText(found.name) } : {};
  if (found.googlePlaceId) {
    const same = await tx.place.findFirst({ where: { googlePlaceId: found.googlePlaceId, ...sameName, ...sameLink, ...open }, select: { id: true, link: true }, orderBy: { link: { sort: "asc", nulls: "last" } } });
    if (same) return take(same);
  }
  if (found.latitude !== null && found.longitude !== null) {
    const near = await tx.place.findFirst({
      where: { latitude: { gte: found.latitude - NEAR, lte: found.latitude + NEAR }, longitude: { gte: found.longitude - NEAR, lte: found.longitude + NEAR }, ...sameName, ...sameLink, ...open },
      select: { id: true, link: true },
      orderBy: { link: { sort: "asc", nulls: "last" } },
    });
    if (near) return take(near);
  } else if (found.link) {
    // A link without a known position: only the same link under the same name is the same place.
    const same = await tx.place.findFirst({ where: { link: found.link, name: sameText(found.name), ...open }, select: { id: true } });
    if (same) return same.id;
  } else {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "places" WHERE lower("name") = lower(${found.name})
      AND "updatedById" IS NOT NULL AND "removedAt" IS NULL
      AND NOT EXISTS (SELECT 1 FROM "member_bases" b WHERE b."placeId" = "places"."id")
      AND (EXISTS (SELECT 1 FROM "programmes" g WHERE g."placeId" = "places"."id" AND (g."kind" <> 'private' OR ${eyes.whole} OR g."id" = ANY(${seen}::uuid[])))
        OR EXISTS (SELECT 1 FROM "trips" t JOIN "programmes" g ON g."id" = t."programmeId" WHERE t."fromPlaceId" = "places"."id" AND (g."kind" <> 'private' OR ${eyes.whole} OR g."id" = ANY(${seen}::uuid[]))))
      ORDER BY ("latitude" IS NULL), ("link" IS NULL), "createdAt" LIMIT 1`;
    if (rows[0]) return rows[0].id;
  }
  const made = await tx.place.create({ data: { ...data, updatedById: userId }, select: { id: true } });
  return made.id;
}
