"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { deleteLogin, endDevicesOf, endTwoStepOf, rename, setActive, setAlertLabel, setLoginName, setPassword, setRights, setUntil } from "@/server/accounts";
import { guarded } from "@/server/guarded";

// Logins: Global Admin only, checked here (authorize("accounts")), never only by hiding buttons.

const Id = z.string().min(1).max(64);

/** The last day of a temporary login. */
export async function untilLogin(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const id = Id.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const r = await setUntil(user, id.data, form.get("loginUntil"), form.get("was"));
    revalidatePath("/settings", "layout");
    return r;
  });
}

/** What a login may add: new people, new logins. */
export async function rightsLogin(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const id = Id.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const on = (k: string) => form.get(k) === "1";
    const r = await setRights(user, id.data, { addsPeople: on("addsPeople"), addsLogins: on("addsLogins"), addsMember: on("addsMember") }, { addsPeople: on("peopleWas"), addsLogins: on("loginsWas"), addsMember: on("memberWas") });
    revalidatePath("/", "layout");
    return r;
  });
}

/** Deletes a login; the person, if there is one, stays in the list. */
export async function removeLogin(_: ActionState, form: FormData): Promise<ActionResult> {
  const back = form.get("back");
  const r = await guarded(async () => {
    const user = await authorize("accounts");
    const id = Id.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const r = await deleteLogin(user, id.data);
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
  if (r.ok && back === "1") redirect("/settings/people");
  return r;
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

/** Another mail ID to sign in with. */
export async function mailLogin(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const id = Id.safeParse(form.get("id"));
    // Their own needs the password: Settings → Security.
    if (!id.success || id.data === user.id) return refuse("invalid");
    const r = await setLoginName(user, id.data, form.get("username"), form.get("was"));
    revalidatePath("/settings", "layout");
    return r;
  });
}

export async function endTwoStepFor(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const id = Id.safeParse(form.get("id"));
    if (!id.success) return refuse("invalid");
    const r = await endTwoStepOf(user, id.data);
    revalidatePath("/settings", "layout");
    return r;
  });
}

/** One device of a login, or all of them. */
export async function endDeviceOf(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const id = Id.safeParse(form.get("id"));
    const session = form.get("session");
    if (!id.success || (session !== null && !Id.safeParse(session).success)) return refuse("invalid");
    const r = await endDevicesOf(user, id.data, session as string | null);
    revalidatePath("/settings", "layout");
    return r;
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
