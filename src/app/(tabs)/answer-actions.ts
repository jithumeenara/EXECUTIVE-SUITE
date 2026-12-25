"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import type { AlertAnswer } from "@/lib/alerts";
import { authorize } from "@/lib/authz";
import { inApp } from "@/server/alert-settle";
import { answerAlert } from "@/server/alerts";
import { guarded } from "@/server/guarded";

const Input = z.object({ id: z.uuid(), type: z.enum(["left", "call", "pa", "no", "later"]), value: z.string().max(5).optional() });

/** An answer to an alert on ഇന്ന്. Every login may answer; the first answer counts, wherever it came from. */
export async function answerFromApp(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const p = Input.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid");
    const { id, type } = p.data;
    let answer: AlertAnswer;
    if (type === "later") {
      const value = (p.data.value ?? "").trim();
      if (!/^\d{1,3}$/.test(value) || Number(value) < 1) return refuse("numberWrong", ["value"]);
      answer = { type, value: Number(value) };
    } else answer = { type };
    const r = await answerAlert(inApp(user), id, answer);
    revalidatePath("/", "layout");
    return r.ok ? done("saved") : refuse(r.why === "answered" ? "alertAnswered" : r.why === "tooLate" ? "alertLate" : "alertSettled");
  });
}
