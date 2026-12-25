"use server";

import { revalidatePath } from "next/cache";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isWeekend } from "@/lib/day-states";
import { STATE_CODES, stateName, type StateCode } from "@/lib/state-names";
import { showsDelhi } from "@/lib/term";
import { addDaysKey, parseDateKey, todayKey } from "@/lib/time";
import { DELHI_REACH_DAYS, MAX_DELHI_DAYS } from "@/lib/where-now";
import { audit } from "@/server/audit";
import { guarded } from "@/server/guarded";
import { getMember } from "@/server/member";

// The Kerala / Delhi icon: one tap corrects it, and Parliament days are added in the calendar. Every
// office login may. For a member of the assembly nothing about Delhi is taken.

const text = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

/** "Now in …", said by a person. The same thing said twice within a few seconds (a double tap) counts once. */
export async function sayWhere(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const parliament = text(form, "state") === "parliament";
    const state = (parliament ? "DL" : text(form, "state")) as StateCode;
    if (!STATE_CODES.includes(state)) return refuse("invalid", ["state"]);
    const member = await getMember();
    if (!member || (state === "DL" && !showsDelhi(member.post))) return refuse("invalid", ["state"]);
    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended('where-mark', 0))`;
      const last = await tx.whereMark.findFirst({ orderBy: [{ at: "desc" }, { id: "desc" }] });
      if (last && last.state === state && last.parliament === parliament && Date.now() - last.at.getTime() < 5_000) return;
      const m = await tx.whereMark.create({ data: { state, parliament, byId: user.id } });
      await audit(tx, actorOf(user), "app", { action: "where.say", entityType: "where", entityId: m.id, summary: `Now in ${parliament ? "Parliament" : stateName(state, "en")}` });
    });
    return done("saved");
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

/** Adds Parliament days, or takes the mark away (`on` = "0"). */
export async function markDelhiDays(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const from = text(form, "from");
    const until = text(form, "until") || from;
    const on = text(form, "on") !== "0";
    const member = await getMember();
    if (!member || !showsDelhi(member.post)) return refuse("invalid");
    const today = todayKey();
    if (!parseDateKey(from) || !parseDateKey(until) || until < from || until > addDaysKey(from, MAX_DELHI_DAYS - 1) || from < addDaysKey(today, -DELHI_REACH_DAYS) || until > addDaysKey(today, DELHI_REACH_DAYS)) return refuse("delhiDaysWrong", ["until"]);
    const days: Date[] = [];
    // A session leaves out Saturdays and Sundays; one day chosen by itself may be one.
    const weekdays = on && until > from && text(form, "weekdays") === "1";
    for (let d = from; d <= until; d = addDaysKey(d, 1)) if (!weekdays || !isWeekend(d)) days.push(new Date(`${d}T00:00:00Z`));
    if (!days.length) return refuse("delhiDaysWrong", ["until"]);
    await prisma.$transaction(async (tx) => {
      const { count } = on ? await tx.delhiDay.createMany({ data: days.map((day) => ({ day, byId: user.id })), skipDuplicates: true }) : await tx.delhiDay.deleteMany({ where: { day: { in: days } } });
      if (count) await audit(tx, actorOf(user), "app", { action: on ? "delhi.mark" : "delhi.unmark", entityType: "where", entityId: from, summary: `Parliament days ${from === until ? from : `${from} to ${until}`}: ${on ? "marked" : "mark taken away"}`, after: { days: count } });
    });
    return done("saved");
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
