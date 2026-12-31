"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { guarded } from "@/server/guarded";
import { setMascotLogins } from "@/server/mascot";

const Shown = z.array(z.string().regex(/^[\w-]{1,64}:[01]$/)).max(1000);
const Ticked = z.array(z.string().regex(/^[\w-]{1,64}$/)).max(1000);

/** Which logins may have the mascot. Global Admin only, checked here on the server. */
export async function saveMascotLogins(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const shown = Shown.safeParse(form.getAll("shown"));
    const ticked = Ticked.safeParse(form.getAll("login"));
    if (!shown.success || !ticked.success) return refuse("invalid");
    const now = new Set(ticked.data);
    const r = await setMascotLogins(user, shown.data.map((s) => ({ id: s.slice(0, -2), was: s.endsWith("1"), now: now.has(s.slice(0, -2)) })));
    revalidatePath("/", "layout");
    return r;
  });
}
