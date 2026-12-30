"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { alertDaysOf, cleanText } from "@/lib/fund-input";
import { officerPicks } from "@/lib/officers";
import { NEW_STAGE } from "@/lib/stage-list";
import { guarded } from "@/server/guarded";
import { mustSeeTodo } from "@/server/private";
import { addWorkFile } from "@/server/uploads";
import { addHoldDays, moveFile, removeWork, saveStagePlan, saveWork, type NewStage } from "@/server/works";

// Works: every office login. Every input is checked again in src/server/works.ts.

const Uuid = z.string().uuid();
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};
const okId = (v: string) => Uuid.safeParse(v).success;
const idOrEmpty = (v: string) => v === "" || okId(v);

export async function submitWork(_: ActionState, form: FormData): Promise<ActionResult> {
  let to: string | undefined;
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const ids = [id, str(form, "categoryId"), str(form, "stageId"), str(form, "responsibleId"), str(form, "todoId")];
    if (!ids.every(idOrEmpty)) return refuse("invalid");
    await mustSeeTodo(user, str(form, "todoId"));
    const out = await saveWork(user, {
      id: id || undefined,
      version: str(form, "version"),
      categoryId: str(form, "categoryId"),
      name: str(form, "name"),
      sanctioned: str(form, "sanctioned"),
      spent: str(form, "spent"),
      place: str(form, "place"),
      placeWas: str(form, "placeWas"),
      fy: str(form, "fy"),
      since: str(form, "since"),
      stageId: str(form, "stageId"),
      officers: officerPicks(form),
      area: str(form, "area"),
      esakshi: str(form, "esakshi"),
      followUpOn: str(form, "followUpOn"),
      responsibleId: str(form, "responsibleId"),
      note: str(form, "note"),
      todoId: str(form, "todoId") || undefined,
    });
    if (out.r.ok) {
      revalidatePath("/", "layout");
      to = `/fund/work/${out.id ?? id}`;
    }
    return out.r;
  });
  if (r.ok && to) redirect(to);
  return r;
}

export async function submitMove(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const workId = str(form, "workId");
    const was = str(form, "was");
    if (!okId(workId) || !idOrEmpty(was) || !idOrEmpty(str(form, "stageId"))) return refuse("invalid");
    const r = await moveFile(user, { workId, was, stageId: str(form, "stageId"), officers: officerPicks(form), day: str(form, "day"), spent: str(form, "spent"), note: str(form, "note") });
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}

export async function submitStagePlan(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const workId = str(form, "workId");
    const stageId = str(form, "stageId");
    if (!okId(workId)) return refuse("invalid");
    let fresh: NewStage | undefined;
    if (stageId === NEW_STAGE) {
      const name = cleanText(str(form, "newStage"), 120);
      if (!name) return refuse("nameMissing", ["newStage"]);
      if (name.length > 120) return refuse("invalid", ["newStage"]);
      const days = alertDaysOf(str(form, "alertDays"));
      if (days === null) return refuse("daysWrong", ["alertDays"]);
      const before = str(form, "before");
      const scope = str(form, "scope");
      if ((before && !okId(before)) || (scope !== "one" && scope !== "all")) return refuse("invalid");
      fresh = { name, days, before, all: scope === "all" };
    } else if (!okId(stageId)) return refuse("tripChoiceGone", ["stageId"]);
    const r = await saveStagePlan(user, { fresh, workId, version: str(form, "version"), stageId, use: str(form, "use"), expectedOn: str(form, "expectedOn"), amount: str(form, "amount"), officers: str(form, "officersShown") ? officerPicks(form) : undefined });
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}

export async function submitDays(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const workId = str(form, "workId");
    const moveId = str(form, "moveId");
    if (!okId(workId) || !okId(moveId)) return refuse("invalid");
    const r = await addHoldDays(user, workId, moveId, str(form, "shown"), str(form, "days"));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}

export async function submitWorkFile(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const workId = str(form, "workId");
    if (!okId(workId)) return refuse("invalid");
    const r = await addWorkFile(user, workId, form.get("file"));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}

export async function deleteWork(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (!okId(id)) return refuse("invalid");
    const r = await removeWork(user, id, str(form, "version"));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
  if (r.ok) redirect("/fund");
  return r;
}
