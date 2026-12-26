"use server";

import { wayKey } from "@/lib/journey-due";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getDictionary, getLocale } from "@/i18n/server";
import { dmy } from "@/i18n/format";
import { askAnyway, done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { kindName } from "@/lib/kinds";
import { hoursOf, sittingDays } from "@/lib/sitting-days";
import { STATE_CODES, stateName, type StateCode } from "@/lib/state-names";
import { houseOf, showsDelhi } from "@/lib/term";
import { addDaysKey, istDateKey, istDayRange, parseDateKey, parseISTDateTime, todayKey } from "@/lib/time";
import { DELHI_REACH_DAYS, MAX_DELHI_DAYS } from "@/lib/where-now";
import { audit } from "@/server/audit";
import { inheritCrew } from "@/server/day-crew";
import { guarded } from "@/server/guarded";
import { getMember } from "@/server/member";
import { housePlace, SITTING } from "@/server/parliament";
import { placeRow } from "@/server/places";
import { clashLines } from "@/server/programme-plan";
import { isPlanned } from "@/server/where";

// The Kerala / Delhi icon: one tap corrects it, and Parliament is put on the schedule from the calendar. Every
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
    // Only what the schedule has: the picture follows the schedule, not the other way round.
    if (!(await isPlanned(state, parliament))) return refuse("whereNotPlanned", ["state"]);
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

/** Takes the mark of a Parliament day away: those added before Parliament came on the schedule. */
export async function removeDelhiDay(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const day = text(form, "day");
    if (!parseDateKey(day)) return refuse("invalid");
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.delhiDay.deleteMany({ where: { day: new Date(`${day}T00:00:00Z`) } });
      if (count) await audit(tx, actorOf(user), "app", { action: "delhi.unmark", entityType: "where", entityId: day, summary: `Parliament days ${day}: mark taken away`, after: { days: count } });
    });
    return done("saved");
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

/** Puts the sittings of the member's house on the schedule: one programme for each day, at the usual hours or that day's own. */
export async function addSittingDays(_: ActionState, form: FormData): Promise<ActionResult> {
  let firstNew = "";
  const r = await guarded(async () => {
    const user = await authorize();
    const from = text(form, "from");
    const until = text(form, "until") || from;
    const quiet = text(form, "quiet") === "1";
    const member = await getMember();
    // A form opened while the member sat in the other house is not taken.
    const kind = member ? houseOf(member.post) : null;
    if (!kind || text(form, "house") !== kind) return refuse("invalid");
    const today = todayKey();
    if (!parseDateKey(from) || !parseDateKey(until) || until < from || until > addDaysKey(from, MAX_DELHI_DAYS - 1) || from < addDaysKey(today, -DELHI_REACH_DAYS) || until > addDaysKey(today, DELHI_REACH_DAYS)) return refuse("delhiDaysWrong", ["until"]);
    const days = sittingDays(from, until, text(form, "weekdays") === "1");
    if (!days.length) return refuse("delhiDaysWrong", ["until"]);
    const read = hoursOf(days, (k) => (form.has(k) ? text(form, k) : null));
    if (!read.ok) return refuse(read.say, read.fields);
    const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
    const title = kindName(t, kind);
    return prisma.$transaction(
      async (tx) => {
        for (const d of days) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"programme-day:" + d}))`;
        // A day that has it already keeps it as it is (a second tap too).
        const there = new Set((await tx.programme.findMany({ where: { ...SITTING, kind, startsAt: { gte: istDayRange(from).start, lt: istDayRange(until).end } }, select: { startsAt: true } })).map((p) => istDateKey(p.startsAt)));
        const left = days.filter((d) => !there.has(d));
        if (!left.length) return done("saved");
        const placeId = await placeRow(tx, housePlace(t, kind), user.id);
        const rows = left.map((d) => {
          const { start, end } = read.hours.get(d)!;
          return { d, start, end, startsAt: parseISTDateTime(`${d}T${start}`)!, endsAt: parseISTDateTime(`${d}T${end}`)! };
        });
        if (text(form, "anyway") !== "1") {
          const lines: string[] = [];
          for (const x of rows) for (const l of await clashLines(tx, { id: "00000000-0000-0000-0000-000000000000", title, startsAt: x.startsAt, reachAt: null, endsAt: x.endsAt, placeId }, locale)) lines.push(`${dmy(x.d)}: ${l}`);
          if (lines.length) return askAnyway(lines.length > 8 ? [...lines.slice(0, 8), "…"] : lines);
        }
        for (const x of rows) {
          const p = await tx.programme.create({ data: { kind, quiet, title, startsAt: x.startsAt, endsAt: x.endsAt, placeId, createdById: user.id, updatedById: user.id }, select: { id: true } });
          firstNew ||= p.id;
          await inheritCrew(tx, user, { id: p.id, title, kind, startsAt: x.startsAt });
          await audit(tx, actorOf(user), "app", { action: "programme.create", entityType: "programme", entityId: p.id, summary: `Programme added: ${title}, ${x.d} ${x.start} to ${x.end}${quiet ? ", no messages to the member meanwhile" : ""}`, after: { kind, title, date: x.d, start: x.start, until: x.end, ...(quiet ? { quiet: "on" } : {}) } });
        }
        // By car: the way there and back is not asked about.
        if (kind === "parliament" && text(form, "go") === "car")
          await tx.visitNote.createMany({ data: [wayKey("out", days[0]), wayKey("back", days.at(-1)!)].map((key) => ({ key, answer: "car", byId: user.id })), skipDuplicates: true });
        // The programme says it now; an old mark of the same day is not needed beside it.
        const { count } = await tx.delhiDay.deleteMany({ where: { day: { in: left.map((d) => new Date(`${d}T00:00:00Z`)) } } });
        if (count) await audit(tx, actorOf(user), "app", { action: "delhi.unmark", entityType: "where", entityId: left[0], summary: `Parliament days ${left[0]} to ${left.at(-1)}: marks replaced by the programmes`, after: { days: count } });
        return done("saved");
      },
      { maxWait: 10_000, timeout: 60_000 },
    );
  });
  if (r.ok) revalidatePath("/", "layout");
  // They go by flight or train: the ticket is asked for next.
  const go = text(form, "go");
  if (r.ok && firstNew && text(form, "house") === "parliament" && (go === "flight" || go === "train")) redirect(`/programmes/${firstNew}/trip?add=${go}`);
  // From the page that adds a programme: the month with those days.
  const first = text(form, "from");
  if (r.ok && text(form, "show") === "1") redirect(`/calendar?m=${first.slice(0, 7)}&d=${first}`);
  return r;
}
