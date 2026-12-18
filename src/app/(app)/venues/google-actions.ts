"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { fullWhere } from "@/server/programme-privacy";
import { audit } from "@/lib/audit";
import { AuthorizationError, MANAGERS, authorize, executiveFilter } from "@/lib/authz";
import { errorState, requiredText, uuid } from "@/lib/forms";
import { haversineKm } from "@/lib/travel-estimate";
import { PLACE_ID } from "@/lib/google-maps";
import type { Dictionary } from "@/i18n/dictionaries/en";
import { getDictionary } from "@/i18n/server";
import { allowLookup } from "@/server/maps-link";
import { placeLine } from "@/lib/place-region";
import { placeById, roadBetween, suggestPlaces, type FoundPlace, type Refusal } from "@/server/maps-search";

// Google Maps, asked only when the office taps for it: places by name, and the road between the places
// of two programmes. Nothing that Google says is saved by itself: a place is saved when it is chosen,
// the km and time when the person saves them.

type Added = { ok: true; venue: { value: string; label: string }; isNew: boolean };
type No = { ok: false; error: string };

const words = (t: Dictionary["maps"]): Record<Refusal, string> => ({ "no-key": t.noKey, "used-up": t.usedUp, key: t.badKey, busy: t.busy, none: t.none });

/** Finding one place takes two look-ups (the name, then the one chosen). The day's allowance is the real cap. */
const PER_MINUTE = 20;

/** The same checks for every look-up: an office account, and not too many a minute. */
async function start() {
  const user = await authorize(MANAGERS);
  const t = (await getDictionary()).maps;
  if (!allowLookup(`google:${user.id}`, Date.now(), PER_MINUTE)) throw new AuthorizationError(t.tooMany);
  return { user, t };
}

const no = (err: unknown): No => ({ ok: false, error: errorState(err).error ?? "Something went wrong. Please try again." });

const Session = z.uuid();
const Search = z.object({ text: z.string().trim().min(3).max(120), session: Session });

/** Up to five places for a name. Reads only. */
export async function findPlaces(text: unknown, session: unknown): Promise<{ ok: true; places: FoundPlace[] } | No> {
  try {
    const { t } = await start();
    const input = Search.safeParse({ text, session });
    if (!input.success) return { ok: false, error: t.typeMore };
    const found = await suggestPlaces(input.data.text, input.data.session);
    return found.ok ? { ok: true, places: found.value } : { ok: false, error: words(t)[found.why] };
  } catch (err) {
    return no(err);
  }
}

const Chosen = z.object({ id: z.string().regex(PLACE_ID), name: requiredText("Name", 160), session: Session });

/** Where a chosen place is, for the venue form. Reads only: the form saves it. */
export async function placePosition(id: unknown, session: unknown): Promise<{ ok: true; lat: string; lng: string; address: string | null; country: string | null; state: string | null; district: string | null; placeId: string } | No> {
  try {
    const { t } = await start();
    const input = Chosen.pick({ id: true, session: true }).safeParse({ id, session });
    if (!input.success) return { ok: false, error: t.none };
    const found = await placeById(input.data.id, input.data.session);
    return found.ok ? { ok: true, lat: String(found.value.lat), lng: String(found.value.lng), address: found.value.address, ...found.value.region, placeId: found.value.id ?? input.data.id } : { ok: false, error: words(t)[found.why] };
  } catch (err) {
    return no(err);
  }
}

/** Closer than this with the same name is the same place. */
const SAME_KM = 1;

/**
 * Saves a place chosen from Google as one of the office's venues and gives it back for the list.
 * One with the same name within a kilometre is used instead of a second copy, also after a double tap.
 */
export async function addFoundPlace(id: unknown, name: unknown, session: unknown): Promise<Added | No> {
  let done: Added;
  try {
    const { user, t } = await start();
    const input = Chosen.safeParse({ id, name, session });
    if (!input.success) return { ok: false, error: t.none };
    const found = await placeById(input.data.id, input.data.session);
    if (!found.ok) return { ok: false, error: words(t)[found.why] };
    const { lat: latitude, lng: longitude, address, region } = found.value;
    const placeId = found.value.id ?? input.data.id;
    done = await prisma.$transaction(async (tx): Promise<Added> => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`venue:${input.data.name.toLowerCase()}`}, 0))`;
      const label = (v: { name: string; district: string | null; state: string | null; country: string | null }) => (placeLine(v) ? `${v.name} (${placeLine(v)})` : v.name);
      const select = { id: true, name: true, district: true, state: true, country: true, latitude: true, longitude: true } as const;
      const named = (n: string) => tx.venue.findMany({ where: { name: { equals: n, mode: "insensitive" } }, select });
      const near = (v: { latitude: number | null; longitude: number | null }) => v.latitude !== null && v.longitude !== null && haversineKm({ latitude: v.latitude, longitude: v.longitude }, { latitude, longitude }) <= SAME_KM;
      const same = await named(input.data.name);
      const there = same.find(near);
      if (there) return { ok: true, venue: { value: there.id, label: label(there) }, isNew: false };
      // Another place has this name already: the address tells them apart.
      const full = same.length > 0 && address ? `${input.data.name}, ${address}`.slice(0, 160) : input.data.name;
      if (full !== input.data.name) {
        const again = (await named(full)).find(near);
        if (again) return { ok: true, venue: { value: again.id, label: label(again) }, isNew: false };
      }
      const v = await tx.venue.create({ data: { name: full, address, latitude, longitude, placeId, country: region.country, state: region.state, district: region.district }, select });
      await audit(tx, { actorId: user.id, action: "venue.create", entityType: "venue", entityId: v.id, summary: `Created venue “${v.name}” (found on Google Maps)` });
      return { ok: true, venue: { value: v.id, label: label(v) }, isNew: true };
    });
  } catch (err) {
    return no(err);
  }
  if (done.isNew) revalidatePath("/", "layout");
  return done;
}

/** Km and minutes by road between the places of two programmes. Reads only: the person looks at it and saves it. */
export async function roadFromGoogle(fromId: unknown, toId: unknown): Promise<{ ok: true; km: number; minutes: number } | No> {
  try {
    const { user, t } = await start();
    const ids = z.tuple([uuid, uuid]).safeParse([fromId, toId]);
    if (!ids.success || ids.data[0] === ids.data[1]) return { ok: false, error: t.noPin };
    // Only programmes this person may see.
    const found = await prisma.programme.findMany({ where: { id: { in: ids.data }, ...(await executiveFilter(user)), AND: [fullWhere(user)] }, select: { id: true, executiveId: true, venue: { select: { latitude: true, longitude: true } } } });
    const [a, b] = ids.data.map((id) => found.find((p) => p.id === id));
    const point = (p: typeof a) => (p?.venue && p.venue.latitude !== null && p.venue.longitude !== null ? { latitude: p.venue.latitude, longitude: p.venue.longitude } : null);
    const [from, to] = [point(a), point(b)];
    if (!a || !b || a.executiveId !== b.executiveId || !from || !to) return { ok: false, error: t.noPin };
    const road = await roadBetween(from, to);
    return road.ok ? { ok: true, ...road.value } : { ok: false, error: road.why === "none" ? t.noRoad : words(t)[road.why] };
  } catch (err) {
    return no(err);
  }
}
