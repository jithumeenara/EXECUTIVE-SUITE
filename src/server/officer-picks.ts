import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { refuse, type ActionResult } from "@/lib/action-result";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { FIELD, sealField } from "@/lib/field-crypto";
import { cleanText } from "@/lib/fund-input";
import { isUuid } from "@/lib/ids";
import { OFFICERS_MAX, type OfficerPicks } from "@/lib/officers";
import { PHONE_RE } from "@/lib/people";
import { audit } from "@/server/audit";

type Tx = Prisma.TransactionClient;
type Picked = { ok: true; list: { id: string; name: string }[] } | { ok: false; r: ActionResult };

/** Adds one officer. The phone is sealed and never written to the history. */
export async function createOfficer(tx: Tx, by: CurrentUser, o: { name: string; designation: string | null; office: string | null; phone: string }) {
  const row = await tx.officer.create({ data: { name: o.name, designation: o.designation, office: o.office, phoneSealed: sealField(o.phone, FIELD.officerPhone), createdById: by.id, updatedById: by.id }, select: { id: true } });
  await audit(tx, actorOf(by), "app", { action: "officer.create", entityType: "officer", entityId: row.id, summary: `Officer added: ${o.name}${o.phone ? ", phone added" : ""}`, after: { name: o.name, designation: o.designation, office: o.office } });
  return row.id;
}

/**
 * The officers chosen in a form, checked and locked; a new one typed there is added first. Call it
 * after every other check of the save: it writes. `by` null (Telegram) adds nobody.
 */
export async function pickOfficers(tx: Tx, by: CurrentUser | null, picks: OfficerPicks): Promise<Picked> {
  const bad = (say: Parameters<typeof refuse>[0], field: string): Picked => ({ ok: false, r: refuse(say, [field]) });
  if (picks.ids.length + picks.fresh.length > OFFICERS_MAX) return bad("officersMany", "officerId");
  if (!picks.ids.every(isUuid)) return bad("tripChoiceGone", "officerId");
  const fresh = [];
  for (const f of by ? picks.fresh : []) {
    const name = cleanText(f.name, 120);
    const designation = cleanText(f.designation, 120) || null;
    const phone = f.phone.trim();
    if (!name) return bad("nameMissing", "newOfficerName");
    if (name.length > 120 || (designation?.length ?? 0) > 120) return bad("invalid", "newOfficerName");
    if (phone && !PHONE_RE.test(phone)) return bad("badPhone", "newOfficerPhone");
    fresh.push({ name, designation, office: null, phone });
  }
  const rows = picks.ids.length ? await tx.$queryRaw<{ id: string; name: string }[]>`SELECT "id", "name" FROM "officers" WHERE "id" = ANY(${picks.ids}::uuid[]) AND "active" ORDER BY "id" FOR SHARE` : [];
  const list = picks.ids.flatMap((id) => rows.find((r) => r.id === id) ?? []);
  if (list.length !== picks.ids.length) return bad("tripChoiceGone", "officerId");
  for (const f of fresh) list.push({ id: await createOfficer(tx, by!, f), name: f.name });
  return { ok: true, list };
}
