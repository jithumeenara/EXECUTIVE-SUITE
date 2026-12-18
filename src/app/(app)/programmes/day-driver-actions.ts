"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { MANAGERS, assertExecutiveVisible, authorize, AuthorizationError } from "@/lib/authz";
import { canFillDay } from "@/lib/day-people";
import { errorState, uuid, type FormState } from "@/lib/forms";
import { formatDate, parseDateKey, todayKey } from "@/lib/time";
import { getDictionary } from "@/i18n/server";
import { driversOfDay } from "@/server/day-drivers";

/**
 * Who drives this executive: on this day only, or from this day on (the usual driver). One tap on a
 * name. The same tap again changes nothing, and a choice somebody else made meanwhile is not replaced.
 */
export async function chooseDayDriver(_: FormState, formData: FormData): Promise<FormState> {
  let stale = false;
  try {
    const user = await authorize(MANAGERS);
    const t = (await getDictionary()).dayDriver;
    const field = (name: string) => String(formData.get(name) ?? "").toLowerCase();
    const executiveId = uuid.safeParse(field("executive"));
    const date = field("date");
    const day = parseDateKey(date);
    const wanted = field("driver"); // "none": nobody drives
    const everyDay = field("every") === "1";
    if (!executiveId.success || !day || !canFillDay(date, todayKey()) || (wanted !== "none" && !uuid.safeParse(wanted).success)) return { error: t.changed };
    // What has been stays as it was.
    if (everyDay && date < todayKey()) return { error: t.changed };
    await assertExecutiveVisible(user, executiveId.data);
    const driver = wanted === "none" ? null : await prisma.driver.findFirst({ where: { id: wanted, active: true, isDriver: true }, select: { id: true, name: true } });
    if (wanted !== "none" && !driver) return { error: t.gone };

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`day-driver:${executiveId.data}`}, 0))`;
      const now = (await driversOfDay(date, [executiveId.data], tx)).get(executiveId.data);
      const before = now ? (now.driver?.id ?? "none") : "";
      if (before === wanted && (everyDay ? now!.usual : true)) return;
      if (field("was") !== before) {
        stale = true;
        throw new AuthorizationError(t.changed);
      }
      const of = { executiveId: executiveId.data };
      // This day's own choice goes: the new one takes its place, or is the usual driver.
      await tx.dayDriver.deleteMany({ where: { ...of, date: day, everyDay: false } });
      if (everyDay) await tx.dayDriver.deleteMany({ where: { ...of, date: { gte: day }, everyDay: true } });
      const usual = (await driversOfDay(date, [executiveId.data], tx)).get(executiveId.data);
      // Back to the usual driver: nothing has to be kept for this day.
      if (!usual || (usual.driver?.id ?? "none") !== wanted) await tx.dayDriver.create({ data: { ...of, date: day, everyDay, driverId: driver?.id ?? null, createdById: user.id } });
      const executive = await tx.executive.findUniqueOrThrow({ where: { id: executiveId.data }, select: { name: true } });
      await audit(tx, {
        actorId: user.id,
        action: "day.driver",
        entityType: "executive",
        entityId: executiveId.data,
        summary: `${executive.name} ${everyDay ? "from" : "on"} ${formatDate(day)}${everyDay ? " on" : ""}: ${driver ? `driven by ${driver.name}` : "no driver"}`,
        data: { date, everyDay, before, after: wanted },
      });
    });
  } catch (err) {
    if (stale) revalidatePath("/", "layout");
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
