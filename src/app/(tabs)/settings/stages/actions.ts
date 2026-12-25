"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { getDictionary } from "@/i18n/server";
import { guarded } from "@/server/guarded";
import { addStartingStages, moveStage, removeStage, saveStage, switchStage } from "@/server/work-setup";

// Settings → Stages: every office login.

const Uuid = z.string().uuid();
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};
const okId = (v: string) => Uuid.safeParse(v).success;
const after = (r: ActionResult) => {
  if (r.ok) revalidatePath("/", "layout");
  return r;
};

/** The nine usual stages, named in the language of the person who adds them. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export async function startStages(_: ActionState, _form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const t = await getDictionary();
    return after(await addStartingStages(user, t.fundSet.startingStages));
  });
}

export async function submitStage(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (id && !okId(id)) return refuse("invalid");
    return after(await saveStage(user, { id: id || undefined, version: str(form, "version"), name: str(form, "name"), alertDays: str(form, "alertDays"), mark: str(form, "mark"), usual: str(form, "usual") }));
  });
  if (r.ok) redirect("/settings/stages");
  return r;
}

export async function toggleStage(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const on = str(form, "on");
    if (!okId(id) || (on !== "1" && on !== "0")) return refuse("invalid");
    return after(await switchStage(user, id, on === "1"));
  });
}

export async function orderStage(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    const dir = str(form, "dir");
    const swapWith = str(form, "with");
    if (!okId(id) || (dir !== "up" && dir !== "down") || (swapWith !== "" && !okId(swapWith))) return refuse("invalid");
    return after(await moveStage(user, id, dir, swapWith));
  });
}

export async function deleteStage(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (!okId(id)) return refuse("invalid");
    return after(await removeStage(user, id, str(form, "version")));
  });
  if (r.ok) redirect("/settings/stages");
  return r;
}
