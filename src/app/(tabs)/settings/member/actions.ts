"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { actorOf, authorize } from "@/lib/authz";
import { changes } from "@/lib/changes";
import { prisma } from "@/lib/db";
import { checkMember } from "@/lib/member-input";
import { mayAddMemberLogin } from "@/lib/current-user";
import { en } from "@/i18n/dictionaries/en";
import { audit } from "@/server/audit";
import { guarded, guardedCars } from "@/server/guarded";
import { renameMember } from "@/server/member-people";
import { addMemberLogin } from "@/server/people";

const NEXT = new Set(["/settings?tab=office", "/"]);

/**
 * Saves the member and the term. Any login may (it is not a Global Admin power). The form posts
 * the version it showed: a change somebody else saved meanwhile is refused, not overwritten.
 */
export async function saveMember(_: ActionState, form: FormData): Promise<ActionResult> {
  let next = "/settings?tab=office";
  let added = false;
  const result = await guardedCars(async () => {
    const user = await authorize();
    const c = checkMember(Object.fromEntries(form));
    if (!c.ok) return refuse(c.say, c.fields);
    const v = c.value;
    const was = String(form.get("was") ?? "");
    const asked = String(form.get("next") ?? "");
    if (NEXT.has(asked)) next = asked;
    return prisma.$transaction(async (tx) => {
      // One writer at a time, also for the very first save (no row to lock yet).
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('member'))`;
      const cur = await tx.member.findUnique({ where: { id: 1 } });
      if ((cur ? cur.updatedAt.toISOString() : "") !== was) return refuse("stale");
      const data = { name: v.name, post: v.post, honorific: v.honorific, designation: v.designation, seat: v.seat, termFrom: new Date(`${v.from}T00:00:00Z`), termTo: new Date(`${v.to}T00:00:00Z`), updatedById: user.id };
      const now = { name: v.name, post: v.post, honorific: v.honorific, designation: v.designation, seat: v.seat, from: v.from, to: v.to };
      const old = cur
        ? { name: cur.name, post: cur.post, honorific: cur.honorific, designation: cur.designation, seat: cur.seat, from: cur.termFrom.toISOString().slice(0, 10), to: cur.termTo.toISOString().slice(0, 10) }
        : null;
      const diff = old ? changes(old, now) : null;
      if (diff && diff.changed.length === 0) return { ok: true as const };
      if (cur && cur.name !== v.name) await renameMember(tx, v.name, user);
      await tx.member.upsert({ where: { id: 1 }, create: { id: 1, ...data }, update: data });
      await audit(tx, actorOf(user), "app", {
        action: cur ? "member.update" : "member.create",
        entityType: "member",
        entityId: "1",
        summary: cur ? `Member changed: ${diff!.changed.join(", ")}` : `Member filled in: ${v.name}, ${en.member.posts[v.post]}, ${v.from} – ${v.to}`,
        before: diff?.before as never,
        after: (diff?.after ?? now) as never,
      });
      added = !cur && mayAddMemberLogin(user);
      return { ok: true as const };
    });
  });
  if (!result.ok) return result;
  // Just added: whoever may add the login goes on to the login, on the same page.
  if (added) next = next === "/" ? "/settings/member?first=1" : "/settings/member";
  revalidatePath("/", "layout");
  redirect(next);
}

/** The member's own login: whoever the Global Admin lets, checked in addMemberLogin. */
export async function submitMemberLogin(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const r = await addMemberLogin(user, { username: form.get("username"), password: form.get("password") });
    if (r.ok) revalidatePath("/", "layout");
    return r;
  });
}
