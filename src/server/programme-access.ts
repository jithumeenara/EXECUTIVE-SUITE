import "server-only";
import { prisma } from "@/lib/db";
import { personKey } from "@/lib/day-people";
import type { Privacy } from "@/lib/programme-privacy";
import type { Role } from "@/lib/roles";
import { dictionaryFor } from "@/i18n/server";
import type { Locale } from "@/i18n";
import { CATEGORY_SELECT, categoryView } from "@/server/staff-categories";

// Who may be given a private programme (the Admins choose, src/app/(app)/programmes/privacy-actions.ts):
// this executive's PAs and the staff. Somebody with a login is stored by the login ("u:"), so the
// app, Telegram and the worker all find them the same way; a staff row without one by the row ("d:").
// The Admins and the executive always see it, so they are not offered.

export interface PrivacyOption {
  key: string;
  name: string;
  what: string;
}

const notBanned = { OR: [{ banned: false }, { banned: null }] };

export async function privacyOptions(executiveId: string, locale: Locale): Promise<PrivacyOption[]> {
  const [pas, staff] = await Promise.all([
    prisma.user.findMany({
      where: { deletedAt: null, role: "pa", paAssignments: { some: { executiveId } }, ...notBanned },
      orderBy: { name: "asc" },
      select: { id: true, name: true, role: true },
    }),
    prisma.driver.findMany({
      where: { active: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true, isDriver: true, userId: true, user: { select: { role: true, deletedAt: true, banned: true } }, category: { select: CATEGORY_SELECT } },
    }),
  ]);
  const t = dictionaryFor(locale);
  const out: PrivacyOption[] = pas.map((u) => ({ key: personKey({ userId: u.id, driverId: null }), name: u.name, what: t.roles[u.role as Role] }));
  for (const s of staff) {
    // A login that is gone or blocked is chosen by the row (Telegram), never by the account.
    const login = s.userId && s.user && !s.user.deletedAt && !s.user.banned && !["admin", "superadmin", "executive"].includes(s.user.role ?? "") ? s.userId : null;
    const key = personKey(login ? { userId: login, driverId: null } : { userId: null, driverId: s.id });
    if (out.some((o) => o.key === key)) continue; // a PA who is also on the staff list: once
    out.push({ key, name: s.name, what: s.category ? categoryView(s.category, locale).label : s.isDriver ? t.day.driver : "" });
  }
  return out;
}

/** What is stored now: the level and the people, as keys. */
export async function privacyState(programmeId: string) {
  const p = await prisma.programme.findUnique({ where: { id: programmeId }, select: { privacy: true, access: { select: { userId: true, driverId: true } } } });
  if (!p) return null;
  return { privacy: p.privacy as Privacy, keys: p.access.map((a) => personKey(a)).sort() };
}

/** The fingerprint the form carries, so a change somebody else made meanwhile is not overwritten. */
export const privacyWas = (s: { privacy: Privacy; keys: string[] }) => `${s.privacy}|${[...s.keys].sort().join(",")}`;
