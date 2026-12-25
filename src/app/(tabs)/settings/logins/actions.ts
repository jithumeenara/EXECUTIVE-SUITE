"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { createLogin, rename, setActive, setAlertLabel, setPassword } from "@/server/accounts";
import { guarded } from "@/server/guarded";

// Logins: Global Admin only, checked here (authorize("accounts")), never only by hiding buttons.

const Id = z.string().min(1).max(64);

export async function addLogin(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const r = await createLogin(user, { name: form.get("name"), username: form.get("username"), password: form.get("password") });
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}

export async function switchLogin(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const id = Id.safeParse(form.get("id"));
    const on = form.get("on");
    if (!id.success || (on !== "1" && on !== "0")) return refuse("invalid");
    const r = await setActive(user, id.data, on === "1");
    revalidatePath("/", "layout");
    return r;
  });
}

export async function newPassword(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const id = Id.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    return setPassword(user, id.data, form.get("password"));
  });
}

export async function renameLogin(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const id = Id.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const r = await rename(user, id.data, form.get("name"), form.get("was"));
    revalidatePath("/", "layout");
    return r;
  });
}

export async function labelLogin(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const id = Id.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const r = await setAlertLabel(user, id.data, form.get("label"), form.get("was"));
    revalidatePath("/settings", "layout");
    return r;
  });
}
