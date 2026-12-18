"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError, assertExecutiveVisible, authorize } from "@/lib/authz";
import { readPersonKey } from "@/lib/day-people";
import { errorState, uuid, type FormState } from "@/lib/forms";
import { PRIVACY_ADMINS, isPrivacy } from "@/lib/programme-privacy";
import { fmt } from "@/i18n";
import { getDictionary, getLocale } from "@/i18n/server";
import { privacyOptions, privacyState, privacyWas } from "@/server/programme-access";

const MAX_CHOSEN = 30;

/**
 * Who sees a programme: everyone, "Busy" for the others, or hidden from them, and the people who see
 * it all the same. Only the Admins (Global Admin, Lead PA) choose, from this executive's PAs and the
 * staff. Saving what is already stored changes nothing; a choice somebody else changed since the
 * popup was opened is never overwritten (`was`).
 */
export async function saveProgrammePrivacy(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize([...PRIVACY_ADMINS]);
    const t = (await getDictionary()).programme.privacy;
    const id = uuid.safeParse(String(formData.get("id") ?? "").toLowerCase());
    const privacy = formData.get("privacy");
    if (!id.success || !isPrivacy(privacy)) return { error: t.changed };
    const p = await prisma.programme.findUnique({ where: { id: id.data }, select: { id: true, executiveId: true, title: true } });
    if (!p) return { error: "This programme no longer exists." };
    await assertExecutiveVisible(user, p.executiveId);

    // Everyone: nobody needs choosing, so the list goes.
    const chosen = privacy === "OPEN" ? [] : [...new Set(formData.getAll("person").map(String))].sort();
    if (chosen.length > MAX_CHOSEN) return { error: fmt(t.tooMany, { count: MAX_CHOSEN }) };
    if (chosen.some((k) => !readPersonKey(k))) return { error: t.changed };
    const options = new Map((await privacyOptions(p.executiveId, await getLocale())).map((o) => [o.key, o.name]));

    await prisma.$transaction(async (tx) => {
      // One change at a time for this programme.
      await tx.$executeRaw`SELECT id FROM programmes WHERE id = ${p.id}::uuid FOR UPDATE`;
      const before = await privacyState(p.id);
      if (!before) throw new AuthorizationError("This programme no longer exists.");
      const next = { privacy, keys: chosen };
      if (privacyWas(next) === privacyWas(before)) return;
      if (String(formData.get("was") ?? "") !== privacyWas(before)) throw new AuthorizationError(t.changed);
      // Only people offered now, or already given it (somebody who left keeps it until taken off).
      if (chosen.some((k) => !options.has(k) && !before.keys.includes(k))) throw new AuthorizationError(t.changed);

      await tx.programme.update({ where: { id: p.id }, data: { privacy, updatedById: user.id } });
      const gone = before.keys.filter((k) => !chosen.includes(k));
      for (const k of gone) await tx.programmeAccess.deleteMany({ where: { programmeId: p.id, ...readPersonKey(k)! } });
      const added = chosen.filter((k) => !before.keys.includes(k));
      if (added.length > 0) await tx.programmeAccess.createMany({ data: added.map((k) => ({ programmeId: p.id, ...readPersonKey(k)!, createdById: user.id })), skipDuplicates: true });
      const names = (keys: string[]) => keys.map((k) => options.get(k) ?? "someone who left").join(", ");
      const level = privacy === "OPEN" ? "everyone" : privacy === "BUSY" ? "Busy for others" : "hidden from others";
      await audit(tx, {
        actorId: user.id,
        action: "programme.privacy",
        entityType: "programme",
        entityId: p.id,
        summary: `“${p.title}”: shown to ${level}${chosen.length ? `; also sees it: ${names(chosen)}` : ""}${gone.length ? `; taken off: ${names(gone)}` : ""}`,
        data: { privacy, before: before.privacy, added, removed: gone },
      });
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}
