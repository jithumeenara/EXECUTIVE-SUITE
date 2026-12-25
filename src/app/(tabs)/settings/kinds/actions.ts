"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { guarded } from "@/server/guarded";
import { kindByName, removeKind, renameKind } from "@/server/kinds";

// Settings → Types of programme: every office login.

const str = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

export async function saveKind(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const code = str(form, "code");
    if (code) return renameKind(user, code, str(form, "version"), str(form, "newKind"));
    const made = await kindByName(user, str(form, "newKind"));
    if (!made.ok) return made.result;
    return made.made ? { ok: true as const } : refuse("kindTaken", ["newKind"]);
  });
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  redirect("/settings/kinds");
}

export async function dropKind(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => removeKind(await authorize(), str(form, "code")));
  if (!r.ok) return r;
  revalidatePath("/", "layout");
  redirect("/settings/kinds");
}
