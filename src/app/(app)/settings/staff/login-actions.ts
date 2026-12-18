"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { AuthorizationError, authorize } from "@/lib/authz";
import { USER_MANAGERS } from "@/lib/permissions";
import { isGlobalAdmin } from "@/lib/hidden-admin";
import { prisma } from "@/lib/db";
import { errorState, formObject, optionalDate, zodErrors, type FormState } from "@/lib/forms";
import { USER_NAME, isUserNameLogin, toLoginEmail } from "@/lib/login-name";
import { LOGIN_KINDS, SCHEDULE_RANGES, TRAVEL_SCOPES } from "@/lib/staff-access";
import { DELETED_EMAIL_DOMAIN, assertStillRole, giveBackCreate, lockAccountChanges, takeCreate } from "@/server/accounts";
import { addDaysKey, parseDateKey, todayKey } from "@/lib/time";
import { getDictionary } from "@/i18n/server";
import { applyStaffAccess, type AccessInput } from "@/server/staff-login";

// Settings → Staff → a person → Login (Global Administrator and Admin (Lead PA)): whether they sign in
// at all, and what they see and may do. Their category gives the first values; the person's own are
// final. Only the Global Administrator makes a login work as an Admin or changes one that does; for an
// Admin a new login counts against their account limit.

const tick = z
  .string()
  .optional()
  .transform((v) => v === "on");

const AccessSchema = z.object({
  driverId: z.uuid("Choose a valid person."),
  range: z.enum(SCHEDULE_RANGES, "Choose what they see."),
  travel: z.enum(TRAVEL_SCOPES, "Choose which trips they see."),
  markTrips: tick,
  markProgrammes: tick,
  seeContacts: tick,
  kind: z.enum(LOGIN_KINDS, "Choose what the login is for."),
  /** A login for a few days, or with no end. */
  lasts: z.enum(["until", "always"], "Choose how long the login works."),
  until: optionalDate("Last day"),
});

const LoginSchema = AccessSchema.extend({
  login: z
    .string()
    .trim()
    .min(1, "Enter a user name or an email.")
    .max(200)
    .transform((v, ctx) => {
      const email = toLoginEmail(v);
      const ok = isUserNameLogin(email) ? USER_NAME.test(email.split("@")[0]) : z.email().safeParse(email).success && !email.endsWith(`@${DELETED_EMAIL_DOMAIN}`);
      if (!ok) ctx.addIssue({ code: "custom", message: "Use 3 to 30 small letters or digits (for example rahim), or an email address." });
      return email;
    }),
  password: z.string().min(12, "Use at least 12 characters.").max(128, "Use at most 128 characters."),
});

/** The ticked executives (a repeated field, which formObject keeps only once). */
function executiveIds(formData: FormData): string[] | null {
  const ids = z.array(z.uuid()).min(1).max(100).safeParse([...new Set(formData.getAll("executiveIds").map(String))]);
  return ids.success ? ids.data : null;
}

/** Only a limited login can end by itself: today or later, a year ahead at most. */
async function lastDay(v: { kind: AccessInput["kind"]; lasts: "until" | "always"; until: Date | null }): Promise<{ until: Date | null } | { refused: FormState }> {
  if (v.kind !== "limited" || v.lasts === "always") return { until: null };
  const today = todayKey();
  if (v.until && v.until >= parseDateKey(today)! && v.until <= parseDateKey(addDaysKey(today, 366))!) return { until: v.until };
  const text = (await getDictionary()).staffLogin.wrongUntil;
  return { refused: { error: text, fieldErrors: { until: text } } };
}
const ONLY_LIMITED_OR_PA = "You cannot give this kind of login. Contact an admin.";
const NO_EXECUTIVE: FormState = { error: "Choose at least one executive.", fieldErrors: { executiveIds: "Choose at least one executive." } };

export async function giveStaffLogin(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(USER_MANAGERS);
    const parsed = LoginSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { driverId, login, password, lasts, until, ...access } = parsed.data;
    if (access.kind === "admin" && !isGlobalAdmin(actor.role)) return { error: ONLY_LIMITED_OR_PA };
    const last = await lastDay({ kind: access.kind, lasts, until });
    if ("refused" in last) return last.refused;
    const executives = access.kind === "admin" ? [] : executiveIds(formData);
    if (!executives) return NO_EXECUTIVE;
    const person = await prisma.driver.findUnique({ where: { id: driverId }, select: { name: true, active: true, userId: true } });
    if (!person || !person.active) return { error: "Only someone who works here can get a login." };
    if (person.userId) return { error: "This person already has a login. Reload the page." };
    if (await prisma.user.findUnique({ where: { email: login }, select: { id: true } })) return { error: "This user name or email is already used.", fieldErrors: { login: "Already in use." } };
    // An Admin's limit is taken first and given back if the login cannot be made.
    await takeCreate(actor);
    // Made as a limited staff login: until the transaction below has linked it, it sees nothing.
    let user: { id: string };
    try {
      ({ user } = await auth.api.createUser({ body: { name: person.name, email: login, password, role: "staff" }, headers: await headers() }));
    } catch (err) {
      await giveBackCreate(isGlobalAdmin(actor.role) ? null : actor.id);
      throw err;
    }
    try {
      await prisma.$transaction(async (tx) => {
        await lockAccountChanges(tx);
        await assertStillRole(tx, actor);
        const linked = await tx.driver.updateMany({ where: { id: driverId, userId: null, active: true }, data: { userId: user.id } });
        if (linked.count === 0) throw new AuthorizationError("Someone just changed this person. Reload the page and try again.");
        await audit(tx, { actorId: actor.id, action: "staff.login", entityType: "user", entityId: user.id, summary: `Gave ${person.name} a login` });
        await applyStaffAccess(tx, actor.id, user.id, { ...access, until: last.until, executiveIds: executives });
      });
    } catch (err) {
      // Nobody has used the account yet: take it away again, so the name can be used next time.
      await prisma.user.delete({ where: { id: user.id } });
      await giveBackCreate(isGlobalAdmin(actor.role) ? null : actor.id);
      throw err;
    }
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

export async function saveStaffAccess(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(USER_MANAGERS);
    const parsed = AccessSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { driverId, lasts, until, ...access } = parsed.data;
    if (access.kind === "admin" && !isGlobalAdmin(actor.role)) return { error: ONLY_LIMITED_OR_PA };
    const last = await lastDay({ kind: access.kind, lasts, until });
    if ("refused" in last) return last.refused;
    const executives = access.kind === "admin" ? [] : executiveIds(formData);
    if (!executives) return NO_EXECUTIVE;
    await prisma.$transaction(async (tx) => {
      await lockAccountChanges(tx);
      await assertStillRole(tx, actor);
      const person = await tx.driver.findUnique({ where: { id: driverId }, select: { userId: true, user: { select: { role: true } } } });
      if (!person?.userId) throw new AuthorizationError("This person has no login any more. Reload the page.");
      // A login that works as an Admin is the Global Administrator's to change (read under the lock).
      if (person.user?.role === "admin" && !isGlobalAdmin(actor.role)) throw new AuthorizationError("You cannot change this account. Contact an admin.");
      await applyStaffAccess(tx, actor.id, person.userId, { ...access, until: last.until, executiveIds: executives });
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}
