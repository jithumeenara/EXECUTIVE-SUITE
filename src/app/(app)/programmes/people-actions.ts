"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { MANAGERS, assertExecutiveVisible, authorize, AuthorizationError } from "@/lib/authz";
import { canFillDay, MAX_PEOPLE, peopleKey, personKey, readPeople, readPersonKey } from "@/lib/day-people";
import { errorState, uuid, type FormState } from "@/lib/forms";
import { formatDate, formatTime, parseDateKey, todayKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { dayPeopleOptions } from "@/server/day-people";

/**
 * The people who go with one executive on one day, saved as one list. Saving the same list again
 * changes nothing, and a list somebody else changed since the popup was opened is never overwritten.
 */
export async function saveDayPeople(_: FormState, formData: FormData): Promise<FormState> {
  let stale = false;
  try {
    const user = await authorize(MANAGERS);
    const t = (await getDictionary()).people;
    const field = (name: string) => String(formData.get(name) ?? "");
    const executiveId = uuid.safeParse(field("executive").toLowerCase()); // one spelling, so one lock
    const date = field("date");
    const day = parseDateKey(date);
    if (!executiveId.success || !day || !canFillDay(date, todayKey())) return { error: t.changed };
    await assertExecutiveVisible(user, executiveId.data);

    const chosen = [...new Set(formData.getAll("person").map(String))];
    if (chosen.length > MAX_PEOPLE) return { error: fmt(t.tooMany, { count: MAX_PEOPLE }) };
    if (chosen.some((k) => !readPersonKey(k))) return { error: t.changed };
    const names = new Map((await dayPeopleOptions(executiveId.data, await getLocale())).map((o) => [o.key, o.name]));
    const read = readPeople(date, chosen.map((key) => ({ key, from: field(`from ${key}`), until: field(`until ${key}`) })));
    if ("wrong" in read) return { error: fmt(t.wrongTimes, { name: names.get(read.wrong) ?? "" }) };
    const next = peopleKey(read.people);

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`day-people:${executiveId.data}:${date}`}, 0))`;
      const where = { executiveId: executiveId.data, date: day };
      const rows = await tx.dayPerson.findMany({ where, select: { id: true, userId: true, driverId: true, startsAt: true, endsAt: true, user: { select: { name: true } }, driver: { select: { name: true } } } });
      const old = rows.map((r) => ({ id: r.id, key: personKey(r), from: r.startsAt, until: r.endsAt }));
      const before = peopleKey(old);
      if (next === before) return;
      if (field("was") !== before) {
        stale = true;
        throw new AuthorizationError(t.changed);
      }
      // Only people on this executive's list, or already on this day (somebody who has left since).
      for (const r of rows) if (!names.has(personKey(r))) names.set(personKey(r), r.driver?.name ?? r.user?.name ?? "");
      if (read.people.some((p) => !names.has(p.key))) throw new AuthorizationError(t.changed);

      const keep = new Set(read.people.map((p) => p.key));
      await tx.dayPerson.deleteMany({ where: { ...where, id: { in: old.filter((o) => !keep.has(o.key)).map((o) => o.id) } } });
      for (const p of read.people) {
        const was = old.find((o) => o.key === p.key);
        const times = { startsAt: p.from, endsAt: p.until };
        if (!was) await tx.dayPerson.create({ data: { ...where, ...readPersonKey(p.key)!, ...times, createdById: user.id } });
        else if (peopleKey([was]) !== peopleKey([p])) await tx.dayPerson.update({ where: { id: was.id }, data: times });
      }
      const list = read.people.map((p) => `${names.get(p.key)}${p.from ? ` from ${formatTime(p.from)}` : ""}${p.until ? ` until ${formatTime(p.until)}` : ""}`);
      const executive = await tx.executive.findUniqueOrThrow({ where: { id: executiveId.data }, select: { name: true } });
      await audit(tx, {
        actorId: user.id,
        action: "day.people",
        entityType: "executive",
        entityId: executiveId.data,
        summary: `With ${executive.name} on ${formatDate(day)}: ${list.join(", ") || "nobody"}`,
        data: { date, before, after: next },
      });
    });
  } catch (err) {
    // The page gets the new list, so closing and opening the popup again shows it.
    if (stale) revalidatePath("/", "layout");
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
