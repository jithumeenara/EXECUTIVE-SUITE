"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { guarded } from "@/server/guarded";
import { removeOfficer, saveOfficer, switchOfficer } from "@/server/work-setup";

// Settings → Officers: every office login. The phone is sealed on the server.

const Uuid = z.string().uuid();
const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

export async function submitOfficer(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = str(form, "id");
    if (id && !Uuid.safeParse(id).success) return refuse("invalid");
    const r = await saveOfficer(user, { id: id || undefined, version: str(form, "version"), name: str(form, "name"), designation: str(form, "designation"), office: str(form, "office"), phone: str(form, "phone"), phoneWas: str(form, "phoneWas") });
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
  if (r.ok) redirect("/settings/officers");
  return r;
}

export async function toggleOfficer(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const id = Uuid.safeParse(form.get("id"));
    const on = form.get("on");
    if (!id.success || (on !== "1" && on !== "0")) return refuse("invalid");
    const r = await switchOfficer(user, id.data, on === "1");
    revalidatePath("/", "layout");
    return r;
  });
}

export async function deleteOfficer(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = Uuid.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const out = await removeOfficer(user, id.data, str(form, "version"));
    if (out.ok) revalidatePath("/", "layout");
    return out;
  });
  if (r.ok) redirect("/settings/officers");
  return r;
}
