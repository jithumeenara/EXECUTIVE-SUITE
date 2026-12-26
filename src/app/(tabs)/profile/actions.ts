"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult, ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { guarded } from "@/server/guarded";
import { rename } from "@/server/accounts";
import { isMemberLogin } from "@/server/member";
import { setMemberPhoto, setOwnPhoto } from "@/server/uploads";

// The member's photo: every office login may change it, like the member's other details.

export async function submitMemberPhoto(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const r = await setMemberPhoto(user, form.get("file"));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}

// One's own profile: the row is always the signed-in login's, never one named by the form.

export async function submitOwnPhoto(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    // The member's login has no photo of its own: it is the member's.
    const r = await ((await isMemberLogin(user.id)) ? setMemberPhoto : setOwnPhoto)(user, form.get("file"));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}

export async function submitOwnName(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const r = await rename(user, user.id, form.get("name"), form.get("was"));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}
