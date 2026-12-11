import "server-only";
import { prisma } from "@/lib/db";
import type { Tx } from "@/lib/audit";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { describeContactChange, type ContactInput, type ProgrammeContactView } from "@/lib/programme-contacts";

/**
 * Contacts of the given programmes, phones decrypted. The caller must already have checked that
 * the user may see these programmes (requireUser + visibleExecutiveIds / assertExecutiveVisible).
 */
export async function contactsFor(programmeIds: string[], tx: Tx = prisma): Promise<Map<string, ProgrammeContactView[]>> {
  const out = new Map<string, ProgrammeContactView[]>();
  if (programmeIds.length === 0) return out;
  const rows = await tx.programmeContact.findMany({
    where: { programmeId: { in: programmeIds } },
    orderBy: [{ programmeId: "asc" }, { position: "asc" }],
  });
  for (const r of rows) {
    const list = out.get(r.programmeId) ?? [];
    const phone = openField(r.phoneSealed, FIELD.programmeContactPhone);
    list.push({ id: r.id, name: r.name, role: r.role, phone, ...(r.phoneSealed && !phone ? { phoneUnreadable: true } : {}) });
    out.set(r.programmeId, list);
  }
  return out;
}

/**
 * Replaces a programme's contacts (inside the caller's transaction) and says what changed, for the
 * audit log (names, roles, and only whether a phone was added, changed or removed).
 * A row that came from a saved contact whose phone could not be decrypted (keepId) and was left
 * empty keeps that saved phone, so a key problem never wipes numbers.
 */
export async function replaceContacts(tx: Tx, programmeId: string, contacts: ContactInput[]) {
  const existing = await tx.programmeContact.findMany({ where: { programmeId }, orderBy: { position: "asc" } });
  const before = existing.map((r) => ({ name: r.name, role: r.role, phone: openField(r.phoneSealed, FIELD.programmeContactPhone) }));
  await tx.programmeContact.deleteMany({ where: { programmeId } });
  if (contacts.length > 0) {
    await tx.programmeContact.createMany({
      data: contacts.map((c, position) => {
        const kept = !c.phone && c.keepId ? existing.find((r) => r.id === c.keepId)?.phoneSealed : null;
        return { programmeId, position, name: c.name, role: c.role, phoneSealed: kept ?? sealField(c.phone, FIELD.programmeContactPhone) };
      }),
    });
  }
  return describeContactChange(
    before,
    contacts.map((c) => {
      const kept = !c.phone && c.keepId ? existing.find((r) => r.id === c.keepId) : undefined;
      return { name: c.name, role: c.role, phone: kept ? before[existing.indexOf(kept)].phone : c.phone };
    }),
  );
}
