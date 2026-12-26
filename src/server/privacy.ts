import "server-only";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { lookFor, PHONE_MONTHS, phonesBefore, samePhone, type PersonalRow } from "@/lib/privacy";
import { istDateKey } from "@/lib/time";
import { appAudit } from "@/server/audit";
import { getSetting } from "@/server/system-settings";

// Personal data (REBUILD.md 15a): phone numbers of finished programmes go after the months the
// Global Admin chose (the names stay), and everything kept about one person can be found.

export const CONTACT = "privacy.contact";
export const MONTHS = "privacy.phoneMonths";

export const privacySetting = async (key: string) => (await getSetting(key)) ?? "";

const withPhones = (before: Date) => ({ endsAt: { lt: before }, OR: [{ contactPhoneSealed: { not: null } }, { trip: { legs: { some: { pickupPhoneSealed: { not: null } } } } }] });

/** How many finished programmes would lose their numbers with this many months. */
export const phonesOlderThan = (now: Date, months: number) => prisma.programme.count({ where: withPhones(phonesBefore(now, months)) });

/** The worker's part: deletes what is over the chosen time. Nothing chosen: nothing is deleted. */
export async function forgetPhones(now: Date): Promise<number> {
  const months = await privacySetting(MONTHS);
  if (!months || !(PHONE_MONTHS as readonly string[]).includes(months)) return 0;
  const before = phonesBefore(now, Number(months));
  return prisma.$transaction(async (tx) => {
    // Read again under a lock: a choice of "never" made at this moment counts.
    const [still] = await tx.$queryRaw<{ value: string }[]>`SELECT "value" FROM "system_settings" WHERE "key" = ${MONTHS} FOR SHARE`;
    if (still?.value !== months) return 0;
    const old = await tx.programme.findMany({ where: withPhones(before), select: { id: true }, take: 500 });
    if (!old.length) return 0;
    // Locked and looked at again: one that was just moved to a coming day keeps its numbers.
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT "id" FROM "programmes" WHERE "id" = ANY(${old.map((r) => r.id)}::uuid[]) AND "endsAt" < ${before} ORDER BY "id" FOR UPDATE`;
    const ids = rows.map((r) => r.id);
    if (!ids.length) return 0;
    await tx.tripLeg.updateMany({ where: { trip: { programmeId: { in: ids } }, pickupPhoneSealed: { not: null } }, data: { pickupPhoneSealed: null } });
    // The version goes up: a programme form that was open meanwhile cannot put the number back.
    await tx.programme.updateMany({ where: { id: { in: ids } }, data: { contactPhoneSealed: null, version: { increment: 1 } } });
    await appAudit(tx, { action: "privacy.phones", entityType: "setting", entityId: MONTHS, summary: `Phone numbers of ${ids.length} finished programmes deleted (older than ${months} months)`, after: { programmes: ids.length } });
    return ids.length;
  });
}

const MOST = 200;

/** Everything kept under this name or phone number, with the page where it is put right. */
export async function findPersonal(typed: string): Promise<{ rows: PersonalRow[]; more: boolean } | null> {
  const look = lookFor(typed);
  if (!look) return null;
  const phone = "phone" in look ? look.phone : null;
  // Phone numbers are kept locked: they are opened one by one to compare.
  const has = (col: string, sealed: string) => (phone ? { [sealed]: { not: null } } : { [col]: { contains: (look as { name: string }).name, mode: "insensitive" as const } });
  const take = phone ? undefined : MOST + 1;
  const [programmes, invited, legs, people, officers, logins, promises, reasons] = await Promise.all([
    prisma.programme.findMany({ where: has("contactName", "contactPhoneSealed"), select: { id: true, title: true, startsAt: true, contactName: true, contactPhoneSealed: true }, orderBy: { startsAt: "desc" }, take }),
    phone ? [] : prisma.programme.findMany({ where: has("invitedBy", ""), select: { id: true, title: true, startsAt: true, invitedBy: true }, orderBy: { startsAt: "desc" }, take }),
    prisma.tripLeg.findMany({ where: has("pickupName", "pickupPhoneSealed"), select: { pickupName: true, pickupPhoneSealed: true, trip: { select: { programme: { select: { id: true, title: true, startsAt: true } } } } }, take }),
    prisma.person.findMany({ where: { deletedAt: null, ...has("name", "phoneSealed") }, select: { id: true, name: true, phoneSealed: true, designation: true }, take }),
    prisma.officer.findMany({ where: has("name", "phoneSealed"), select: { id: true, name: true, phoneSealed: true, designation: true, office: true }, take }),
    phone ? [] : prisma.user.findMany({ where: { OR: [{ name: { contains: (look as { name: string }).name, mode: "insensitive" } }, { username: { contains: (look as { name: string }).name, mode: "insensitive" } }] }, select: { id: true, name: true, username: true, person: { select: { id: true } } }, take }),
    phone ? [] : prisma.todo.findMany({ where: { OR: [has("text", ""), has("outcomeNote", "")] }, select: { id: true, text: true, programme: { select: { id: true, title: true, startsAt: true } } }, orderBy: { createdAt: "desc" }, take }),
    phone ? [] : prisma.trip.findMany({ where: has("timesReason", ""), select: { timesReason: true, programme: { select: { id: true, title: true, startsAt: true } } }, orderBy: { updatedAt: "desc" }, take }),
  ]);
  const all: PersonalRow[] = [
    ...people.map((p) => ({ where: "person" as const, name: p.name, phone: openField(p.phoneSealed, FIELD.personPhone), about: p.designation, day: null, href: `/settings/people/${p.id}` })),
    ...logins.map((u) => ({ where: "login" as const, name: u.name, phone: null, about: u.username, day: null, href: u.person ? `/settings/people/${u.person.id}` : "/settings/logins" })),
    ...officers.map((o) => ({ where: "officer" as const, name: o.name, phone: openField(o.phoneSealed, FIELD.officerPhone), about: [o.designation, o.office].filter(Boolean).join(", ") || null, day: null, href: `/settings/officers/${o.id}` })),
    ...programmes.map((p) => ({ where: "programme" as const, name: p.contactName ?? "", phone: openField(p.contactPhoneSealed, FIELD.programmeContactPhone), about: p.title, day: istDateKey(p.startsAt), href: `/programmes/${p.id}/edit` })),
    ...invited.map((p) => ({ where: "invitedBy" as const, name: p.invitedBy ?? "", phone: null, about: p.title, day: istDateKey(p.startsAt), href: `/programmes/${p.id}/edit` })),
    ...reasons.map((x) => ({ where: "programme" as const, name: x.timesReason ?? "", phone: null, about: x.programme.title, day: istDateKey(x.programme.startsAt), href: `/programmes/${x.programme.id}` })),
    ...legs.map((l) => ({ where: "pickup" as const, name: l.pickupName ?? "", phone: openField(l.pickupPhoneSealed, FIELD.pickupPhone), about: l.trip.programme.title, day: istDateKey(l.trip.programme.startsAt), href: `/programmes/${l.trip.programme.id}/trip` })),
  ];
  all.push(...promises.map((x) => ({ where: "promise" as const, name: x.text, phone: null, about: x.programme?.title ?? null, day: x.programme ? istDateKey(x.programme.startsAt) : null, href: x.programme ? `/programmes/${x.programme.id}` : "/todo" })));
  const rows = phone ? all.filter((r) => samePhone(r.phone, phone)) : all;
  return { rows: rows.slice(0, MOST), more: rows.length > MOST };
}
