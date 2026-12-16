"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { audit } from "@/lib/audit";
import { AuthorizationError, SYSTEM_ADMINS, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { errorState, formObject, zodErrors, type FormState } from "@/lib/forms";
import { USER_NAME, isUserNameLogin, toLoginEmail } from "@/lib/login-name";
import { SCHEDULE_RANGES, TRAVEL_SCOPES } from "@/lib/staff-access";
import { DELETED_EMAIL_DOMAIN, assertStillGlobalAdmin, lockAccountChanges } from "@/server/accounts";
import { applyStaffAccess } from "@/server/staff-login";
import { dropTelegramLink } from "@/server/telegram/links";

// Settings → Staff → a person → Login (Global Administrator only): whether they sign in at all,
// and what they see and may do. Their category gives the first values; the person's own are final.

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
  worksAsPa: tick,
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
const NO_EXECUTIVE: FormState = { error: "Choose at least one executive.", fieldErrors: { executiveIds: "Choose at least one executive." } };

export async function giveStaffLogin(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(SYSTEM_ADMINS);
    const parsed = LoginSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { driverId, login, password, ...access } = parsed.data;
    const executives = executiveIds(formData);
    if (!executives) return NO_EXECUTIVE;
    const person = await prisma.driver.findUnique({ where: { id: driverId }, select: { name: true, active: true, userId: true } });
    if (!person || !person.active) return { error: "Only someone who works here can get a login." };
    if (person.userId) return { error: "This person already has a login. Reload the page." };
    if (await prisma.user.findUnique({ where: { email: login }, select: { id: true } })) return { error: "This user name or email is already used.", fieldErrors: { login: "Already in use." } };
    // Made as a limited staff login: until the transaction below has linked it, it sees nothing.
    const { user } = await auth.api.createUser({ body: { name: person.name, email: login, password, role: "staff" }, headers: await headers() });
    try {
      await prisma.$transaction(async (tx) => {
        await lockAccountChanges(tx);
        await assertStillGlobalAdmin(tx, actor.id);
        const linked = await tx.driver.updateMany({ where: { id: driverId, userId: null, active: true }, data: { userId: user.id } });
        if (linked.count === 0) throw new AuthorizationError("Someone just changed this person. Reload the page and try again.");
        await audit(tx, { actorId: actor.id, action: "staff.login", entityType: "user", entityId: user.id, summary: `Gave ${person.name} a login` });
        await applyStaffAccess(tx, actor.id, user.id, { ...access, executiveIds: executives });
      });
    } catch (err) {
      // Nobody has used the account yet: take it away again, so the name can be used next time.
      await prisma.user.delete({ where: { id: user.id } });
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
    const actor = await authorize(SYSTEM_ADMINS);
    const parsed = AccessSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { driverId, ...access } = parsed.data;
    const executives = executiveIds(formData);
    if (!executives) return NO_EXECUTIVE;
    const { userId, roleChanged } = await prisma.$transaction(async (tx) => {
      await lockAccountChanges(tx);
      await assertStillGlobalAdmin(tx, actor.id);
      const person = await tx.driver.findUnique({ where: { id: driverId }, select: { userId: true } });
      if (!person?.userId) throw new AuthorizationError("This person has no login any more. Reload the page.");
      return { userId: person.userId, ...(await applyStaffAccess(tx, actor.id, person.userId, { ...access, executiveIds: executives })) };
    });
    if (roleChanged) {
      await auth.api.revokeUserSessions({ body: { userId }, headers: await headers() });
      await dropTelegramLink(userId, "role changed", actor.id);
    }
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved." };
}
