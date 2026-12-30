"use server";

import { revalidatePath } from "next/cache";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { clashesOf } from "@/lib/day-clash";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { onSchedule } from "@/lib/programme-rules";
import { istDateKey } from "@/lib/time";
import { countAgainIn, stayUntil } from "@/server/enough";
import { guarded } from "@/server/guarded";
import { mustSee } from "@/server/private";
import { dayAnalysis } from "@/server/programme-plan";

const str = (form: FormData, k: string) => {
  const v = form.get(k);
  return typeof v === "string" ? v : "";
};

/** "So many minutes are enough", from the red mark: only for the very time the mark showed. */
export async function sayEnough(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const from = str(form, "from");
    const to = str(form, "to");
    if (!isUuid(from) || !isUuid(to) || from === to) return refuse("invalid");
    await mustSee(user, from);
    await mustSee(user, to);
    return prisma.$transaction(async (tx) => {
      const next = await tx.programme.findUnique({ where: { id: to }, select: { title: true, startsAt: true, invitation: true } });
      if (!next || !onSchedule(next)) return refuse("gone");
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"programme-day:" + istDateKey(next.startsAt)}))`;
      const c = clashesOf(await dayAnalysis(tx, istDateKey(next.startsAt))).get(to);
      if (!c?.ask || c.fromId !== from || !c.leaveAt || c.leaveAt.toISOString() !== str(form, "until") || c.leaveAt <= new Date()) return refuse("stale");
      return (await stayUntil(tx, user, from, c.leaveAt, next.title)) ? { ok: true as const, say: "saved" as const } : refuse("stale");
    });
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

/** Taken back: the hour counts again. */
export async function countAgain(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (!isUuid(id)) return refuse("invalid");
    await mustSee(user, id);
    return prisma.$transaction((tx) => countAgainIn(tx, user, id));
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
