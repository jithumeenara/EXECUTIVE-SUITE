"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { errorState, formObject, uuid, type FormState } from "@/lib/forms";
import { gapKey } from "@/lib/conflicts";
import { tripDrafts } from "@/lib/auto-trips";
import { formatTime, parseDateKey, todayKey } from "@/lib/time";
import { fmt } from "@/i18n";
import { getDictionary } from "@/i18n/server";
import { getDayPlan } from "@/server/day-plan";
import { pageViewer } from "@/server/programme-privacy";

const Schema = z.object({
  executiveId: uuid,
  date: z.string().refine((d) => parseDateKey(d) !== null),
  // The gaps the page offered, "from:to,…": only these are planned, so nothing comes that was not shown.
  pairs: z.string().max(4000),
});

/**
 * One tap on the day: a planned car trip for every gap that the page showed without one (TRV-01).
 * Programme times never change. The same tap again plans nothing (each gap is checked under a lock).
 */
export async function planDayTrips(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const t = (await getDictionary()).travel.auto;
    const parsed = Schema.safeParse(formObject(formData));
    if (!parsed.success) return { error: t.nothing };
    const { executiveId, date } = parsed.data;
    await assertExecutiveVisible(user, executiveId);
    if (date < todayKey()) return { error: t.past };
    const shown = new Set(parsed.data.pairs.split(",").filter(Boolean));

    const executive = await prisma.executive.findUnique({ where: { id: executiveId }, select: { id: true, defaultBufferMinutes: true } });
    if (!executive) return { error: t.nothing };
    const plan = await getDayPlan(executive, date, await pageViewer(user));
    const wanted = tripDrafts(plan.analysis.programmes, plan.analysis.gaps, plan.estimates).drafts.filter((d) => shown.has(gapKey(d.fromId, d.toId)));

    const made = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`day-trips:${executiveId}:${date}`}, 0))`;
      let n = 0;
      for (const d of wanted) {
        // A trip planned meanwhile, by this tap before or by somebody else, wins.
        if ((await tx.journey.count({ where: { executiveId, fromProgrammeId: d.fromId, toProgrammeId: d.toId, status: { not: "CANCELLED" } } })) > 0) continue;
        const j = await tx.journey.create({
          data: {
            executiveId,
            fromProgrammeId: d.fromId,
            toProgrammeId: d.toId,
            origin: d.origin,
            destination: d.destination,
            plannedDeparture: d.depart,
            plannedArrival: d.arrive,
            distanceKm: d.km,
            status: "PLANNED",
            segments: { create: { position: 1, mode: "ROAD_OWN_CAR", fromPlace: d.origin, toPlace: d.destination, departAt: d.depart, arriveAt: d.arrive, distanceKm: d.km, pickupStatus: "NOT_NEEDED" } },
          },
        });
        await audit(tx, { actorId: user.id, action: "journey.create", entityType: "journey", entityId: j.id, summary: `Planned journey ${d.origin} → ${d.destination} (${formatTime(d.depart)}–${formatTime(d.arrive)}) from the day's travel times` });
        n++;
      }
      return n;
    });
    revalidatePath("/", "layout");
    if (made === 0) return { error: t.nothing };
    return { ok: true, message: made === 1 ? t.doneOne : fmt(t.done, { n: made }) };
  } catch (err) {
    return errorState(err);
  }
}
