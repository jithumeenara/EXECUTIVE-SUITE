"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import type { ActionResult, ActionState } from "@/lib/action-result";
import { done } from "@/lib/action-result";
import { authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { guarded } from "@/server/guarded";

/** The questions of the first sign-in are over, answered or put off. Only one's own login. */
export async function endWelcome(_: ActionState, _form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    await prisma.user.updateMany({ where: { id: user.id, asksFirst: true }, data: { asksFirst: false } });
    revalidatePath("/", "layout");
    return done();
  });
  if (r.ok) redirect("/");
  return r;
}
