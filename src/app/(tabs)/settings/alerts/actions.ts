"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { DEFAULT_RECIPIENTS, ALERT_KEYS, AUDIENCES, audiencesOf } from "@/lib/alerts";
import { readClock } from "@/i18n/format";
import { readSheetTime } from "@/lib/day-sheet";
import { isUuid } from "@/lib/ids";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { LIMIT_KEYS, STATION_SPAN } from "@/server/alerts";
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
    if (!audiencesOf(alert).includes(who)) return refuse("invalid");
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

const Shown = z.array(z.string().regex(/^[0-9a-f-]{36}:[01]$/)).max(1000);

/** The time of the day's schedule, and the people ticked for it. Only what was changed is written. */
export async function saveSheet(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("alerts");
    const time = readClock(String(form.get("sheetTime") ?? ""));
    if (!time) return refuse("timeMissing", ["sheetTime"]);
    const shown = Shown.safeParse(form.getAll("shown"));
    if (!shown.success) return refuse("invalid");
    const ticked = new Set(form.getAll("person").map(String));
    const changed = shown.data.map((s) => ({ id: s.slice(0, 36), was: s.endsWith("1"), on: ticked.has(s.slice(0, 36)) })).filter((x) => x.was !== x.on);
    if (changed.some((x) => !isUuid(x.id))) return refuse("invalid");
    const result = await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('system:alerts.limits'))`;
      const key = "alerts.sheetTime";
      const now = readSheetTime((await tx.systemSetting.findUnique({ where: { key }, select: { value: true } }))?.value);
      if (time !== now && form.get("timeWas") !== now) return refuse("stale");
      const rows = changed.length ? await tx.$queryRaw<{ id: string; name: string; active: boolean; daySheet: boolean }[]>`SELECT "id", "name", "active", "daySheet" FROM "people" WHERE "id" = ANY(${changed.map((x) => x.id)}::uuid[]) ORDER BY "id" FOR UPDATE` : [];
      const next = changed.filter((x) => rows.find((r) => r.id === x.id)?.daySheet !== x.on);
      if (next.some((x) => !rows.find((r) => r.id === x.id)?.active)) return refuse("stale");
      if (time === now && !next.length) return done("saved");
      if (time !== now) await tx.systemSetting.upsert({ where: { key }, create: { key, value: time, updatedById: user.id }, update: { value: time, updatedById: user.id } });
      for (const x of next) await tx.person.update({ where: { id: x.id }, data: { daySheet: x.on, version: { increment: 1 } } });
      const name = (id: string) => rows.find((r) => r.id === id)!.name;
      await audit(tx, actorOf(user), "app", {
        action: "alerts.sheet",
        entityType: "setting",
        entityId: key,
        summary: `The day's schedule: ${[...(time !== now ? [`at ${time}`] : []), ...next.map((x) => `${name(x.id)} ${x.on ? "on" : "off"}`)].join(", ")}`,
        before: { time: now, people: next.filter((x) => !x.on).map((x) => x.id) },
        after: { time, people: next.filter((x) => x.on).map((x) => x.id) },
      });
      return done("saved");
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
    const bad = next.filter((x) => !x.value.success || Number(x.value.data) > 3650 || (x.key === "leadMinutes" && x.value.data !== "" && (Number(x.value.data) < 5 || Number(x.value.data) > 180)) || (x.key === "wayKm" && x.value.data !== "" && (Number(x.value.data) < 1 || Number(x.value.data) > 300)) || ((x.key === "flightMinutes" || x.key === "trainMinutes") && x.value.data !== "" && (Number(x.value.data) < STATION_SPAN[0] || Number(x.value.data) > STATION_SPAN[1])) || (x.key === "wayFinished" && Number(x.value.data) > 1) || (x.key === "askAgain" && Number(x.value.data) > 2)).map((x) => x.key);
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
