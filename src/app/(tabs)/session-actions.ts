"use server";

import { revalidatePath } from "next/cache";
import { getDictionary, getLocale } from "@/i18n/server";
import { dmy } from "@/i18n/format";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { kindName } from "@/lib/kinds";
import { planSession } from "@/lib/session-edit";
import { hoursOf, sittingDays, type Hours } from "@/lib/sitting-days";
import { houseOf } from "@/lib/term";
import { addDaysKey, istDateKey, istDayRange, parseDateKey, parseISTDateTime } from "@/lib/time";
import { DELHI_REACH_DAYS, MAX_DELHI_DAYS } from "@/lib/where-now";
import { audit } from "@/server/audit";
import { guardedCars } from "@/server/guarded";
import { loosenLegs } from "@/server/journeys";
import { getMember } from "@/server/member";
import { housePlace, SITTING } from "@/server/parliament";
import { placeRow } from "@/server/places";
import { clashLines, type Candidate } from "@/server/programme-plan";
import { moveWays, putSitting, sessionRows, ticketsSaid } from "@/server/sessions";

const text = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" ? v : "";
};

/**
 * A whole session of the house changed at once (owner, 26 Dec 2026): other hours, days left out, longer
 * or shorter. A day that has begun is never touched here, and a day with a ticket, or one that
 * would clash, is asked about first. A day left out is called off, not deleted.
 */
export async function editSession(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guardedCars(async () => {
    const user = await authorize();
    const member = await getMember();
    const kind = member ? houseOf(member.post) : null;
    if (!kind || text(form, "house") !== kind) return refuse("invalid");
    const id = text(form, "id");
    if (!isUuid(id)) return refuse("invalid");
    const now = new Date();
    const today = istDateKey(now);
    const [from, until] = [text(form, "from"), text(form, "until")];
    if (!parseDateKey(from) || !parseDateKey(until) || from < today || until < from || until > addDaysKey(from, MAX_DELHI_DAYS - 1) || until > addDaysKey(today, DELHI_REACH_DAYS)) return refuse("delhiDaysWrong", ["until"]);
    const ticked = new Set(form.getAll("sits"));
    const days = sittingDays(from, until, false).filter((d) => ticked.has(d));
    const read = hoursOf(days, (k) => (form.has(k) ? text(form, k) : null));
    if (!read.ok) return refuse(read.say, read.fields);
    const wanted: Map<string, Hours> = read.hours;
    const ticksQuiet = text(form, "quiet") === "1";
    // Only a tick that was moved changes the days there are: one day may have its messages on by itself.
    const quiet = ticksQuiet === (text(form, "quietWas") === "1") ? null : ticksQuiet;
    const [t, locale] = await Promise.all([getDictionary(), getLocale()]);
    return prisma.$transaction(
      async (tx) => {
        // The rows first, then the days, as every other action on programmes does.
        const seen = (await sessionRows(tx, kind, now)).find((s) => s.rows.some((x) => x.id === id));
        if (!seen) return refuse("stale");
        for (const x of [...seen.rows].sort((a, b) => (a.id < b.id ? -1 : 1))) await tx.$queryRaw`SELECT 1 FROM "programmes" WHERE "id" = ${x.id}::uuid FOR UPDATE`;
        for (const d of [...new Set([...seen.rows.map((x) => x.date), ...wanted.keys()])].sort()) await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${"programme-day:" + d}))`;
        const s = (await sessionRows(tx, kind, now)).find((x) => x.rows.some((y) => y.id === id));
        if (!s) return refuse("stale");
        const plan = planSession(s.rows, wanted, quiet, today);
        // Another session, or one of the same house put there by itself, keeps its days as they are.
        const there = new Set((await tx.programme.findMany({ where: { ...SITTING, kind, startsAt: { gte: istDayRange(from).start, lt: istDayRange(until).end } }, select: { startsAt: true } })).map((p) => istDateKey(p.startsAt)));
        const add = plan.add.filter((d) => !there.has(d.date));
        // One of the days sent has begun since the form was opened: it is not changed, and that is said.
        if (s.rows.some((x) => x.began && ticked.has(x.date))) return refuse("stale");
        // Nothing to change: a second tap, or no change made.
        if (!add.length && !plan.change.length && !plan.off.length) return done("saved");
        if (s.digest !== text(form, "digest")) return refuse("stale");
        if (plan.off.length === s.rows.length && !add.length) return refuse("sessionEmpty");

        const byId = new Map(s.rows.map((x) => [x.id, x]));
        const changed = plan.change.map((d) => {
          const was = byId.get(d.id)!;
          const [startsAt, endsAt] = [parseISTDateTime(`${d.date}T${d.start}`)!, parseISTDateTime(`${d.date}T${d.end}`)!];
          // "Be there at" moves with the beginning.
          const reach = was.reachAt ? new Date(was.reachAt.getTime() + startsAt.getTime() - was.startsAt.getTime()) : null;
          return { ...d, was, startsAt, endsAt, reachAt: reach && reach < endsAt ? reach : null, moved: d.start !== was.start || d.end !== was.end };
        });
        const title = kindName(t, kind);
        const placeId = add.length ? await placeRow(tx, housePlace(t, kind), user.id) : null;
        if (text(form, "anyway") !== "1") {
          const lines: string[] = [];
          for (const x of [...plan.off.map((d) => byId.get(d.id)!), ...changed.filter((d) => d.moved).map((d) => d.was)]) for (const l of ticketsSaid(t, x)) lines.push(`${dmy(x.date)}: ${l}`);
          const after: Candidate[] = [
            ...changed.map((x) => ({ id: x.id, title: x.was.title, kind, startsAt: x.startsAt, reachAt: x.reachAt, endsAt: x.endsAt, placeId: x.was.placeId })),
            ...add.map((x) => ({ id: "00000000-0000-0000-0000-000000000000", title, kind, startsAt: parseISTDateTime(`${x.date}T${x.start}`)!, reachAt: null, endsAt: parseISTDateTime(`${x.date}T${x.end}`)!, placeId })),
          ];
          const without = [...plan.off, ...plan.change].map((x) => x.id);
          for (const [i, c] of after.entries()) {
            if (i < changed.length && !changed[i].moved) continue;
            for (const l of await clashLines(tx, c, locale, { others: after.filter((x) => x !== c), without, far: false })) lines.push(`${dmy(istDateKey(c.startsAt))}: ${l}`);
          }
          if (lines.length) return { ok: false as const, say: "sessionAsk" as const, lines: lines.length > 8 ? [...lines.slice(0, 8), "…"] : lines, confirm: true };
        }

        for (const d of plan.off) {
          const was = byId.get(d.id)!;
          await tx.programme.update({ where: { id: d.id }, data: { status: "cancelled", statusAt: now, statusById: user.id, version: { increment: 1 }, updatedById: user.id } });
          await loosenLegs(tx, d.id, { gone: false, now });
          await audit(tx, actorOf(user), "app", { action: "programme.status", entityType: "programme", entityId: d.id, summary: `${was.title}, ${d.date}: planned → cancelled (left out of the session)`, before: { status: "planned" }, after: { status: "cancelled" } });
        }
        for (const x of changed) {
          await tx.programme.update({ where: { id: x.id }, data: { startsAt: x.startsAt, endsAt: x.endsAt, reachAt: x.reachAt, endSaid: false, quiet: x.quiet, version: { increment: 1 }, updatedById: user.id } });
          await audit(tx, actorOf(user), "app", {
            action: "programme.update",
            entityType: "programme",
            entityId: x.id,
            summary: `Programme changed: ${x.was.title}, ${x.date} (the whole session)`,
            before: { ...(x.moved ? { start: x.was.start, until: x.was.end } : {}), ...(x.was.quiet !== x.quiet ? { quiet: x.was.quiet ? "on" : null } : {}) },
            after: { ...(x.moved ? { start: x.start, until: x.end } : {}), ...(x.was.quiet !== x.quiet ? { quiet: x.quiet ? "on" : null } : {}) },
          });
        }
        for (const x of add) await putSitting(tx, user, { kind, title, quiet: ticksQuiet, placeId, ...x });
        if (add.length) await tx.delhiDay.deleteMany({ where: { day: { in: add.map((x) => new Date(`${x.date}T00:00:00Z`)) } } });
        if (kind === "parliament") {
          const gone = new Set(plan.off.map((x) => x.date));
          const left = [...s.rows.map((x) => x.date).filter((d) => !gone.has(d)), ...add.map((x) => x.date)].sort();
          if (left.length) await moveWays(tx, user.id, { first: s.rows[0].date, last: s.rows.at(-1)!.date }, { first: left[0], last: left.at(-1)! });
        }
        return done("saved");
      },
      { maxWait: 10_000, timeout: 60_000 },
    );
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}
