"use server";

import { revalidatePath } from "next/cache";
import type { ActionResult, ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { guarded } from "@/server/guarded";
import { setMemberPhoto } from "@/server/uploads";

// The member's photo: every office login may change it, like the member's other details.

export async function submitMemberPhoto(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const r = await setMemberPhoto(user, form.get("file"));
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}
