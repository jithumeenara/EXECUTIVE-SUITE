"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { askWhen, done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import type { AlertAnswer } from "@/lib/alerts";
import { readClock } from "@/i18n/format";
import { authorize } from "@/lib/authz";
import { inApp } from "@/server/alert-settle";
import { answerAlert, seenAlert } from "@/server/alerts";
import { guardedCars } from "@/server/guarded";
import { mustSeeAlert } from "@/server/private";

const Input = z.object({ id: z.uuid(), type: z.enum(["left", "arrived", "onTime", "call", "pa", "no", "landed", "did", "seen", "later"]), value: z.string().max(5).optional(), clock: z.string().max(20).optional(), at: z.literal("now").optional() });

/** An answer to an alert on ഇന്ന്. Every login may answer; the first answer counts, wherever it came from. */
export async function answerFromApp(_: ActionState, form: FormData): Promise<ActionResult> {
  return guardedCars(async () => {
    const user = await authorize();
    const p = Input.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid");
    const { id, type } = p.data;
    await mustSeeAlert(user, id);
    if (type === "seen") {
      const r = await seenAlert(inApp(user), id);
      revalidatePath("/", "layout");
      return r === "seen" ? done("saved") : refuse("alertSettled");
    }
    let answer: AlertAnswer;
    if (type === "later") {
      const value = (p.data.value ?? "").trim();
      if (!/^\d{1,3}$/.test(value) || Number(value) < 1) return refuse("numberWrong", ["value"]);
      answer = { type, value: Number(value) };
    } else if (type === "onTime") answer = { type: "arrived", at: "due" };
    else if ((type === "left" || type === "arrived") && p.data.at) answer = { type, at: "now" };
    else if ((type === "left" || type === "arrived") && p.data.clock !== undefined) {
      // A time of one's own; an empty or unreadable one is not "now".
      const clock = readClock(p.data.clock);
      if (!clock) return refuse("timeWrong", ["clock"]);
      answer = { type, at: { clock } };
    } else answer = { type };
    const r = await answerAlert(inApp(user), id, answer);
    if (!r.ok && r.why === "when") return askWhen(r.when);
    revalidatePath("/", "layout");
    return r.ok ? done("saved") : refuse(r.why === "answered" ? "alertAnswered" : r.why === "timeFuture" || r.why === "timeOrder" ? r.why : r.why === "tooLate" ? "alertLate" : "alertSettled");
  });
}
