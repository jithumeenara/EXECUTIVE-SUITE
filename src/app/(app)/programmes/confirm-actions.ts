"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { canFillDay } from "@/lib/day-people";
import { errorState, uuid, type FormState } from "@/lib/forms";
import { formatDate, parseDateKey, todayKey } from "@/lib/time";
import { getDictionary } from "@/i18n/server";
import { getDayConfirmation } from "@/server/day-confirmation";
import { storedAfter } from "@/lib/day-confirm";
import { getDayPlan } from "@/server/day-plan";
import { pageViewer } from "@/server/programme-privacy";

/**
 * The office has looked through a day and confirms it. Only what the page showed is confirmed: when
 * the day changed meanwhile, or has a clash the page did not show, this is refused and the page shows
 * the new day. Confirming the same day
 * again writes nothing, and no programme is changed by it.
 */
export async function confirmDay(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const t = (await getDictionary()).confirm;
    const id = uuid.safeParse(String(formData.get("executive") ?? "").toLowerCase());
    const date = String(formData.get("date") ?? "");
    const day = parseDateKey(date);
    const today = todayKey();
    if (!id.success || !day || !canFillDay(date, today) || date < today) return { error: t.stale };
    await assertExecutiveVisible(user, id.data);
    const executive = await prisma.executive.findUniqueOrThrow({ where: { id: id.data }, select: { id: true, name: true, defaultBufferMinutes: true } });
    const viewer = await pageViewer(user);
    const plan = await getDayPlan(executive, date, viewer);
    const { fingerprint, parts, whole } = await getDayConfirmation(executive.id, date, viewer, user.role);
    const clashes = plan.analysis.issues.filter((i) => i.severity === "critical").length;
    // An estimate can make a clash without any change to the day itself.
    const seen = Number(formData.get("clashes") ?? 0);
    if (!fingerprint || fingerprint !== formData.get("shown") || !(clashes <= seen)) {
      revalidatePath("/", "layout");
      return { error: fingerprint ? t.stale : t.nothing };
    }

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`day-confirm:${executive.id}:${date}`}, 0))`;
      const where = { executiveId_date: { executiveId: executive.id, date: day } };
      const old = await tx.dayConfirmation.findUnique({ where, select: { fingerprint: true } });
      const stored = storedAfter(old?.fingerprint ?? null, parts, whole);
      if (old?.fingerprint === stored) return;
      const now = { fingerprint: stored, confirmedById: user.id, confirmedAt: new Date() };
      await tx.dayConfirmation.upsert({ where, create: { executiveId: executive.id, date: day, ...now }, update: now });
      await audit(tx, {
        actorId: user.id,
        action: "day.confirm",
        entityType: "executive",
        entityId: executive.id,
        summary: `${old ? "Confirmed again" : "Confirmed"} the day of ${executive.name}, ${formatDate(day)}: ${plan.analysis.programmes.filter((p) => p.status !== "DRAFT").length} programme(s), ${plan.journeys.length} trip(s)${clashes ? `, ${clashes} clash(es) left` : ""}`,
        data: { date, clashes, fingerprint: stored },
      });
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
