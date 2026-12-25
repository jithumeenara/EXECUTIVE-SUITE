"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DEFAULT_RECIPIENTS, ALERT_KEYS, AUDIENCES } from "@/lib/alerts";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { LIMIT_KEYS } from "@/server/alerts";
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

const Limit = z.string().trim().regex(/^\d{0,4}$/);

/** The time limits of the alerts. Empty: the usual number; 0: no such alert. */
export async function saveLimits(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("alerts");
    const next = LIMIT_KEYS.map((k) => ({ key: k, value: Limit.safeParse(form.get(k)), was: String(form.get(`${k}Was`) ?? "") }));
    const bad = next.filter((x) => !x.value.success || Number(x.value.data) > 3650 || (x.key === "leadMinutes" && x.value.data !== "" && (Number(x.value.data) < 5 || Number(x.value.data) > 180)) || (x.key === "wayKm" && x.value.data !== "" && (Number(x.value.data) < 1 || Number(x.value.data) > 300)) || (x.key === "wayFinished" && Number(x.value.data) > 1)).map((x) => x.key);
    if (bad.length) return refuse("alertLimitWrong", bad);
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('system:alerts.limits'))`;
      const rows = await tx.systemSetting.findMany({ where: { key: { in: LIMIT_KEYS.map((k) => `alerts.${k}`) } }, select: { key: true, value: true } });
      const now = (k: string) => rows.find((r) => r.key === `alerts.${k}`)?.value ?? "";
      const changed = next.map((x) => ({ key: x.key, value: x.value.data ? String(Number(x.value.data)) : "", was: x.was })).filter((x) => x.value !== now(x.key));
      if (changed.some((x) => x.was !== now(x.key))) return refuse("stale");
      if (!changed.length) return done("saved");
      for (const x of changed) await tx.systemSetting.upsert({ where: { key: `alerts.${x.key}` }, create: { key: `alerts.${x.key}`, value: x.value, updatedById: user.id }, update: { value: x.value, updatedById: user.id } });
      await audit(tx, actorOf(user), "app", {
        action: "alerts.limits",
        entityType: "setting",
        entityId: "alerts.limits",
        summary: `Alert limits: ${changed.map((x) => `${x.key} ${x.value || "usual"}`).join(", ")}`,
        before: Object.fromEntries(changed.map((x) => [x.key, now(x.key)])),
        after: Object.fromEntries(changed.map((x) => [x.key, x.value])),
      });
      return done("saved");
    });
    revalidatePath("/settings/alerts");
    return result;
  });
}
