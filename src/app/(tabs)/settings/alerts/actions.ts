"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DEFAULT_RECIPIENTS, ALERT_KEYS, AUDIENCES } from "@/lib/alerts";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";
import { guarded } from "@/server/guarded";

const Input = z.object({
  alert: z.enum(ALERT_KEYS),
  who: z.enum(AUDIENCES),
  on: z.enum(["1", "0"]),
  /** What the page showed before the tap: a change made meanwhile is refused. */
  was: z.enum(["1", "0"]),
});

/** One switch of "who gets which alert". Global Admin only, checked here on the server. */
export async function setRecipient(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("alerts");
    const p = Input.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid");
    const { alert, who } = p.data;
    const on = p.data.on === "1";
    const result = await prisma.$transaction(async (tx) => {
      const d = DEFAULT_RECIPIENTS[alert];
      // Make the row from the default once, then lock it.
      await tx.$executeRaw`INSERT INTO "alert_recipients" ("alert", "executive", "pa", "along", "driver", "updatedAt") VALUES (${alert}, ${d.executive}, ${d.pa}, ${d.along}, ${d.driver}, now()) ON CONFLICT DO NOTHING`;
      const [row] = await tx.$queryRaw<Record<string, boolean>[]>`SELECT "executive", "pa", "along", "driver" FROM "alert_recipients" WHERE "alert" = ${alert} FOR UPDATE`;
      const now = row[who];
      if (now === on) return done(); // a second tap: already so
      if (now !== (p.data.was === "1")) return refuse("stale");
      await tx.alertRecipient.update({ where: { alert }, data: { [who]: on, updatedById: user.id } });
      await audit(tx, actorOf(user), "app", {
        action: "alerts.recipient",
        entityType: "alert",
        entityId: alert,
        summary: `${alert}: ${who} ${on ? "on" : "off"}`,
        before: { [who]: now },
        after: { [who]: on },
      });
      return done();
    });
    revalidatePath("/settings/alerts");
    return result;
  });
}
