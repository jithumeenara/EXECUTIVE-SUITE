"use server";

import { revalidatePath } from "next/cache";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { parseDateKey } from "@/lib/time";
import { inApp } from "@/server/alert-settle";
import { guarded, guardedCars } from "@/server/guarded";
import { addVisit, skipVisit, visitWork } from "@/server/visits";

// A stop at a work on the way, from the message on Today: added with one tap, or "not this one".

const read = (form: FormData) => {
  const [workId, day, at] = ["workId", "day", "at"].map((k) => String(form.get(k) ?? ""));
  return isUuid(workId) && parseDateKey(day) ? { workId, day, at } : null;
};

export async function addStop(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guardedCars(async () => {
    const user = await authorize();
    const v = read(form);
    if (!v || !/^([01]\d|2[0-3]):[0-5]\d$/.test(v.at)) return refuse("invalid");
    const work = await visitWork(prisma, v.workId);
    if (!work) return refuse("gone");
    const r = await addVisit(user, work, v.day, v.at, "app");
    return r.ok ? done("saved") : refuse(r.why === "already" ? "stopAlready" : "stopNoRoom");
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}

export async function skipStop(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const v = read(form);
    if (!v) return refuse("invalid");
    return (await skipVisit(inApp(user), v.workId, v.day)) ? done("saved") : refuse("gone");
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
