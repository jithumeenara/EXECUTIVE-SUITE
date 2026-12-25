"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { guarded } from "@/server/guarded";
import { allowLookup } from "@/server/maps-link";
import { sendByLink } from "@/server/organiser-links";
import { clientAddress } from "@/server/sign-in-guard";

/**
 * The organiser sends the programme. Public on purpose: the one-time token is the key, no login
 * (DECISIONS 20). At most 20 sends a minute from one address, and a link takes a limited number of tries.
 */
export async function sendProgramme(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    if (!allowLookup(`add:${clientAddress(await headers())}`, Date.now(), 20)) return refuse("tooManySends");
    const token = form.get("token");
    return sendByLink(typeof token === "string" ? token : "", Object.fromEntries([...form].filter(([, v]) => typeof v === "string")));
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
