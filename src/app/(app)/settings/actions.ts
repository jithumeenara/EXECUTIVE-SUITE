"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError, MANAGERS, authorize, type CurrentUser } from "@/lib/authz";
import { enumOf, errorState, formObject, optionalText, phone, requiredText, zodErrors, type FormState } from "@/lib/forms";
import { ROLES, ROLE_LABELS, USER_MANAGERS, assignableRoles, canManageAccount } from "@/lib/permissions";

const password = z.string().min(12, "Use at least 12 characters.").max(128, "Use at most 128 characters.");

// ── Profile ─────────────────────────────────────────────────
export async function updateProfile(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize();
    const parsed = z.object({ name: requiredText("Name", 120) }).safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    await auth.api.updateUser({ body: { name: parsed.data.name }, headers: await headers() });
    await audit(prisma, { actorId: user.id, action: "user.profile", entityType: "user", entityId: user.id, summary: "Updated own profile name" });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Profile saved." };
}

// ── Users (Global Admin, Admin/Lead PA) ─────────────────────
// Global Admin manages every account. Admin (Lead PA) manages only PA and Executive accounts.
// Nobody changes, blocks or resets their own account here (they use their own Settings page).
const CreateUserSchema = z.object({
  name: requiredText("Name", 120),
  email: z.email("Enter a valid email address.").max(200),
  role: enumOf(ROLES, "role"),
  password,
});

const userId = z.string().min(1, "Unknown user.").max(100);

/** Loads an account the actor is allowed to change, or throws. */
async function manageableTarget(actor: CurrentUser, id: string) {
  if (id === actor.id) throw new AuthorizationError("Use your own Settings page to change your account.");
  const target = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, role: true } });
  if (!target) throw new AuthorizationError("Unknown user.");
  if (!canManageAccount(actor.role, target.role)) throw new AuthorizationError("Only a Global Administrator can change this account.");
  return target;
}

export async function createUser(_: FormState, formData: FormData): Promise<FormState> {
  let id: string;
  try {
    const actor = await authorize(USER_MANAGERS);
    const parsed = CreateUserSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { name, email, role, password: pw } = parsed.data;
    if (!assignableRoles(actor.role).includes(role)) return { error: "You cannot create an account with this role.", fieldErrors: { role: "Not allowed for your role." } };
    const exists = await prisma.user.findUnique({ where: { email: email.toLowerCase() }, select: { id: true } });
    if (exists) return { error: "A user with this email already exists.", fieldErrors: { email: "Already in use." } };
    const res = await auth.api.createUser({ body: { name, email: email.toLowerCase(), password: pw, role }, headers: await headers() });
    id = res.user.id;
    await audit(prisma, { actorId: actor.id, action: "user.create", entityType: "user", entityId: id, summary: `Created ${ROLE_LABELS[role]} account for ${name}` });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/settings/users");
  redirect(`/settings/users/${id}`);
}

export async function updateUserRole(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(USER_MANAGERS);
    const parsed = z.object({ userId, role: enumOf(ROLES, "role") }).safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const target = await manageableTarget(actor, parsed.data.userId);
    if (!assignableRoles(actor.role).includes(parsed.data.role)) return { error: "You cannot give this role.", fieldErrors: { role: "Not allowed for your role." } };
    if (target.role === "executive" && parsed.data.role !== "executive") {
      const linked = await prisma.executive.findUnique({ where: { userId: target.id }, select: { id: true } });
      if (linked) return { error: "This account is linked to an executive profile. Unlink it first (Settings → Executives)." };
    }
    await auth.api.setRole({ body: { userId: target.id, role: parsed.data.role }, headers: await headers() });
    await auth.api.revokeUserSessions({ body: { userId: target.id }, headers: await headers() });
    await audit(prisma, { actorId: actor.id, action: "user.role", entityType: "user", entityId: target.id, summary: `Role of ${target.name} changed to ${ROLE_LABELS[parsed.data.role]}; signed out everywhere` });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/settings/users");
  return { ok: true, message: "Role updated. The user was signed out and gets the new role at next sign-in." };
}

export async function resetUserPassword(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(USER_MANAGERS);
    const parsed = z.object({ userId, newPassword: password }).safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const target = await manageableTarget(actor, parsed.data.userId);
    await auth.api.setUserPassword({ body: { userId: target.id, newPassword: parsed.data.newPassword }, headers: await headers() });
    await auth.api.revokeUserSessions({ body: { userId: target.id }, headers: await headers() });
    await audit(prisma, { actorId: actor.id, action: "user.password.reset", entityType: "user", entityId: target.id, summary: `Password of ${target.name} reset; signed out everywhere` });
  } catch (err) {
    return errorState(err);
  }
  return { ok: true, message: "Password changed and the user was signed out everywhere. Share the new password securely (not by email)." };
}

export async function setUserBlocked(formData: FormData) {
  const actor = await authorize(USER_MANAGERS);
  const { userId: id, blocked } = z.object({ userId, blocked: z.enum(["true", "false"]) }).parse(formObject(formData));
  const target = await manageableTarget(actor, id);
  if (blocked === "true") await auth.api.banUser({ body: { userId: target.id, banReason: "Blocked by administrator" }, headers: await headers() });
  else await auth.api.unbanUser({ body: { userId: target.id }, headers: await headers() });
  await audit(prisma, { actorId: actor.id, action: blocked === "true" ? "user.block" : "user.unblock", entityType: "user", entityId: target.id, summary: `${target.name}: account ${blocked === "true" ? "blocked" : "unblocked"}` });
  revalidatePath("/settings/users");
}

// ── Executives (administrators, PA) ──────────────────────────────────
const ExecutiveSchema = z.object({
  id: z.string().optional(),
  name: requiredText("Name", 120),
  designation: optionalText(160),
  phone,
  userId: z
    .string()
    .optional()
    .transform((v) => (v ? v : null)),
  defaultBufferMinutes: z.coerce.number({ error: "Enter minutes." }).int().min(0, "0 to 180 minutes.").max(180, "0 to 180 minutes."),
  active: z
    .string()
    .optional()
    .transform((v) => v === "on"),
});

export async function saveExecutive(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(MANAGERS);
    const parsed = ExecutiveSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, ...data } = parsed.data;
    if (data.userId) {
      const linked = await prisma.user.findUnique({ where: { id: data.userId }, include: { executiveProfile: true } });
      if (!linked || linked.role !== "executive") return { error: "Only an account with the Executive role can be linked.", fieldErrors: { userId: "Choose an Executive account." } };
      if (linked.executiveProfile && linked.executiveProfile.id !== id) return { error: "That account is already linked to another executive.", fieldErrors: { userId: "Already linked." } };
    }
    await prisma.$transaction(async (tx) => {
      if (id) {
        await tx.executive.update({ where: { id }, data });
        await audit(tx, { actorId: user.id, action: "executive.update", entityType: "executive", entityId: id, summary: `Updated executive ${data.name}` });
      } else {
        const e = await tx.executive.create({ data });
        await audit(tx, { actorId: user.id, action: "executive.create", entityType: "executive", entityId: e.id, summary: `Added executive ${data.name}` });
      }
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect("/settings/executives");
}
