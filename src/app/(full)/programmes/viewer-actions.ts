"use server";

import { revalidatePath } from "next/cache";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { isUuid } from "@/lib/ids";
import { guarded } from "@/server/guarded";
import { saveViewers } from "@/server/private";

/** Who sees a private programme whole, chosen by the MP or MLA (DECISIONS 127). */
export async function saveWhoSees(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const user = await authorize();
    const id = form.get("programmeId");
    const was = form.get("was");
    if (typeof id !== "string" || !isUuid(id) || typeof was !== "string" || was.length > 20_000) return refuse("invalid");
    return saveViewers(user, id, form.getAll("who").map(String), was);
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
