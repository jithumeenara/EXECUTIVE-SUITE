"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { guarded } from "@/server/guarded";
import { allowLookup } from "@/server/maps-link";
import { linkByToken, sendByLink } from "@/server/organiser-links";
import { clientAddress } from "@/server/sign-in-guard";

/**
 * The organiser sends the programme. Public on purpose: the one-time token is the key, no login
 * (DECISIONS 20). A link takes a limited number of tries; without one that works, 20 a minute from one address.
 */
export async function sendProgramme(_: ActionState, form: FormData): Promise<ActionResult> {
  const result = await guarded(async () => {
    const given = form.get("token");
    const token = typeof given === "string" ? given : "";
    // A link that works has its own number of tries. The address counts only for the rest, so that
    // strangers behind the same mobile network cannot keep an organiser out.
    const open = (await linkByToken(token, new Date())).state === "open";
    if (!open && !allowLookup(`add:${clientAddress(await headers())}`, Date.now(), 20)) return refuse("tooManySends");
    return sendByLink(token, Object.fromEntries([...form].filter(([, v]) => typeof v === "string")));
  });
  if (result.ok) revalidatePath("/", "layout");
  return result;
}
