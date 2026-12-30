"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { fmt } from "@/i18n/format";
import { getDictionary } from "@/i18n/server";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { PHONE_MONTHS, type PersonalRow } from "@/lib/privacy";
import { audit } from "@/server/audit";
import { guarded } from "@/server/guarded";
import { eyesOf } from "@/server/private";
import { CONTACT, findPersonal, MONTHS, phonesOlderThan } from "@/server/privacy";

// Personal data (Global Admin only, checked here). A name or phone number is only ever posted: it
// never stands in an address, a log or the change history.

/** Saves one plain setting; a value somebody else changed meanwhile is refused. */
async function save(key: string, was: string, value: string, userId: string, entry: { action: string; summary: string }, actor: Parameters<typeof audit>[1]): Promise<ActionResult> {
  return prisma.$transaction(async (tx) => {
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"system:" + key}))`;
    const cur = (await tx.systemSetting.findUnique({ where: { key }, select: { value: true } }))?.value ?? "";
    if (cur === value) return done("saved");
    if (cur !== was) return refuse("stale");
    await tx.systemSetting.upsert({ where: { key }, create: { key, value, updatedById: userId }, update: { value, updatedById: userId } });
    await audit(tx, actor, "app", { ...entry, entityType: "setting", entityId: key });
    return done("saved");
  });
}

const Contact = z.object({ contact: z.string().trim().max(300), was: z.string().max(300) });

/** Who answers questions about personal data. */
export async function saveContact(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize("system");
    const p = Contact.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid", ["contact"]);
    return save(CONTACT, p.data.was, p.data.contact, user.id, { action: "privacy.contact", summary: "Contact for personal data changed" }, actorOf(user));
  });
  if (r.ok) revalidatePath("/settings/privacy");
  return r;
}

const Months = z.object({ months: z.enum(PHONE_MONTHS), was: z.enum(PHONE_MONTHS), anyway: z.enum(["1"]).optional() });

/** After how many months phone numbers go; asked again when some would go at once. */
export async function saveMonths(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize("system");
    const p = Months.safeParse(Object.fromEntries(form));
    if (!p.success) return refuse("invalid", ["months"]);
    const { months, was, anyway } = p.data;
    if (months && months !== was && !anyway) {
      const n = await phonesOlderThan(new Date(), Number(months));
      if (n) return { ok: false as const, say: "monthsAsk" as const, lines: [fmt((await getDictionary()).privacy.monthsCount, { n })], confirm: true };
    }
    return save(MONTHS, was, months, user.id, { action: "privacy.months", summary: months ? `Phone numbers of finished programmes are deleted after ${months} months` : "Phone numbers of finished programmes are kept" }, actorOf(user));
  });
  if (r.ok) revalidatePath("/settings/privacy");
  return r;
}

export type FindState = { result: ActionResult; rows?: PersonalRow[]; more?: boolean } | null;

/** Everything kept about one person. */
export async function findPerson(_: FindState, form: FormData): Promise<FindState> {
  let found: { rows: PersonalRow[]; more: boolean } | null = null;
  const result = await guarded(async () => {
    const user = await authorize("system");
    const who = form.get("who");
    if (typeof who !== "string" || who.length > 120) return refuse("invalid", ["who"]);
    found = await findPersonal(who, await eyesOf(user.id));
    if (!found) return refuse("lookShort", ["who"]);
    const n = found.rows.length;
    // That somebody was looked up, never who.
    await prisma.$transaction((tx) => audit(tx, actorOf(user), "app", { action: "privacy.find", entityType: "setting", entityId: "privacy", summary: `Personal data of one person looked up: ${n} found` }));
    return done();
  });
  return result.ok ? { result, ...found! } : { result };
}
