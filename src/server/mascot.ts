import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { may } from "@/lib/roles";
import { done, refuse, type ActionResult } from "@/lib/action-result";
import { audit } from "@/server/audit";
import { homeCarsOf } from "@/server/day-cars";
import { legTo } from "@/lib/journey-rules";
import { callName, honorWord, mlCase, nameWithHonor, type Honorific } from "@/lib/honorific";
import type { MascotRole, MascotWho } from "@/lib/mascot";
import type { Locale } from "@/i18n/locale";
import { haversineKm, type Point } from "@/lib/travel-estimate";

// Who has the mascot on the dashboard (owner, 30 Dec 2026): the Global Admin says which logins may,
// and each of those switches it on or off for itself.

/** `may`: the choice stands under Settings. `on`: it is shown. */
export const mascotOf = cache(async (userId: string): Promise<{ may: boolean; on: boolean }> => {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { mascot: true, mascotAllowed: true } });
  return { may: !!u?.mascotAllowed, on: !!u?.mascotAllowed && u.mascot };
});

/** The caller's own login only, like the language: no history entry. False: not theirs to choose. */
export async function setOwnMascot(userId: string, on: boolean): Promise<boolean> {
  const r = await prisma.user.updateMany({ where: { id: userId, mascotAllowed: true }, data: { mascot: on } });
  return r.count === 1;
}

export interface MascotLogin {
  id: string;
  name: string;
  allowed: boolean;
  on: boolean;
}

/** Every login that is not deleted, by name. */
export async function mascotLogins(): Promise<MascotLogin[]> {
  const rows = await prisma.user.findMany({ where: { deletedAt: null, active: true }, orderBy: [{ name: "asc" }, { id: "asc" }], select: { id: true, name: true, mascot: true, mascotAllowed: true } });
  return rows.map((u) => ({ id: u.id, name: u.name, allowed: u.mascotAllowed, on: u.mascot }));
}

/** Which logins may have it (Global Admin). `shown`: the logins of the page, with what it said of each. */
export async function setMascotLogins(by: CurrentUser, shown: { id: string; was: boolean; now: boolean }[]): Promise<ActionResult> {
  if (!may(by.role, "accounts")) return refuse("notAllowed");
  const changed = shown.filter((s) => s.was !== s.now).sort((a, b) => (a.id < b.id ? -1 : 1));
  if (!changed.length) return done("saved");
  return prisma.$transaction(async (tx) => {
    for (const c of changed) {
      const [u] = await tx.$queryRaw<{ name: string; mascotAllowed: boolean }[]>`SELECT "name", "mascotAllowed" FROM "user" WHERE "id" = ${c.id} AND "deletedAt" IS NULL FOR UPDATE`;
      // Gone meanwhile, or already so (a second tap).
      if (!u || u.mascotAllowed === c.now) continue;
      await tx.user.update({ where: { id: c.id }, data: { mascotAllowed: c.now } });
      await audit(tx, actorOf(by), "app", { action: "mascot.logins", entityType: "user", entityId: c.id, summary: `${u.name}: mascot on the dashboard: ${c.now ? "yes" : "no"}`, before: { mascotAllowed: u.mascotAllowed }, after: { mascotAllowed: c.now } });
    }
    return done("saved");
  });
}

/** A home or office this near to where they go is one of that town, as in the messages (journey-alerts.ts). */
const NEAR_KM = 150;
/** Where Parliament sits. */
const PARLIAMENT: Point = { latitude: 28.6172, longitude: 77.2082 };

/**
 * Who reads the mascot (owner, 30 Dec 2026): it speaks to each one of what is theirs to do. `next` is the programme
 * the card shows, and only one this login may see: what somebody has to do with a private one is never told.
 */
export async function mascotWho({ user, member, locale, next, legId, now }: { now: Date; user: { id: string; name: string; isMember: boolean }; member: { name: string; honorific: Honorific }; locale: Locale; next: { id: string; kind: string } | null; legId: string | null }): Promise<MascotWho & { goesTo: string | null }> {
  const crew = { select: { driverId: true, people: { select: { personId: true } } } } as const;
  const base = { select: { endedAt: true, place: { select: { latitude: true, longitude: true } } } } as const;
  const [person, trip, leg] = await Promise.all([
    prisma.person.findFirst({ where: { userId: user.id, active: true, deletedAt: null }, select: { id: true, name: true, role: true, officeLeader: true, base, inChargeOf: base } }),
    next ? prisma.trip.findUnique({ where: { programmeId: next.id }, ...crew }) : null,
    legId ? prisma.tripLeg.findUnique({ where: { id: legId }, select: { mode: true, fromText: true, toText: true, toPlace: { select: { latitude: true, longitude: true } }, departsAt: true, pickupPersonId: true, pickupName: true, trip: { select: { ...crew.select, programme: { select: { title: true, kind: true, startsAt: true } } } } } }) : null,
  ]);
  const bases = [person?.base, ...(person?.inChargeOf ?? [])].flatMap((b) => (b && !b.endedAt && b.place.latitude !== null && b.place.longitude !== null ? [{ latitude: b.place.latitude, longitude: b.place.longitude }] : []));
  const near = (p: Point | null) => !!p && bases.some((b) => haversineKm(b, p) <= NEAR_KM);
  const drives = person?.role === "driver";
  // "Somebody else drives" only where somebody else is named.
  const rest = (t: { driverId: string | null } | null | undefined): MascotRole => (person?.officeLeader ? "leader" : drives && t?.driverId ? "standby" : "office");
  const on = (t: { driverId: string | null; people: { personId: string }[] } | null | undefined): MascotRole | null => (!person || !t ? null : t.driverId === person.id ? "driver" : t.people.some((x) => x.personId === person.id) ? "along" : null);
  const goes = leg?.trip?.programme;
  const out = !!goes && leg!.departsAt < goes.startsAt;
  // The driver of the trip takes them to the station on the way there; on the way home it is who fetches them.
  const along = leg?.trip?.people.some((x) => x.personId === person?.id);
  const fetches = !!person && !!leg && (leg.pickupPersonId ? leg.pickupPersonId === person.id : !leg.pickupName && drives && (await homeCarsOf([legId!], now)).get(legId!)?.driverId === person.id);
  const one = honorWord(member.honorific, locale);
  return {
    locale,
    trip: user.isMember ? "member" : (on(trip) ?? (next?.kind === "parliament" && near(PARLIAMENT) ? "there" : rest(trip))),
    leg: user.isMember ? "member" : fetches ? "fetch" : along ? "along" : out && person && leg!.trip!.driverId === person.id ? "driver" : leg && near(legTo(leg)) ? "there" : rest(null),
    to: user.isMember ? one : callName(person?.name ?? user.name),
    sir: nameWithHonor(member.name, member.honorific, locale),
    one,
    whom: locale === "ml" ? mlCase(one, "to") : one,
    forOne: locale === "ml" ? mlCase(one, "for") : one,
    drives,
    // The way there, and not the way home; a private one has no name here (legsOfDay leaves its flights out).
    goesTo: out && goes.kind !== "private" ? goes.title : null,
  };
}
