"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { auth } from "@/lib/auth";
import { clearLockout, lockedUntil, recordFailedSignIn } from "@/server/security-events";
import { emailConfigured, sendMail } from "@/server/mailer";
import { INVITE_DAYS, newInviteToken } from "@/lib/invite-token";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError, MANAGERS, SYSTEM_ADMINS, assertExecutiveVisible, authorize, type CurrentUser } from "@/lib/authz";
import { DELETED_EMAIL_DOMAIN, assertNotLastGlobalAdmin, deleteAccount, giveBackCreate, lockAccountChanges, takeCreate } from "@/server/accounts";
import { enumOf, errorState, formObject, optionalText, optionalUuid, phone, requiredText, uuid, zodErrors, type FormState } from "@/lib/forms";
import { isUserNameLogin } from "@/lib/login-name";
import { ROLES, ROLE_LABELS, USER_MANAGERS, assignableRoles, canManageAccount, type Role } from "@/lib/permissions";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { UploadRejected, removeStoredFile, storeFile } from "@/server/attachments";
import { prepareStaffPhoto } from "@/server/staff";
import { LINK_CODE_MINUTES, newLinkCode } from "@/server/telegram/bot";
import { dropTelegramLink, lockTelegramChat, telegramRole } from "@/server/telegram/links";
import { getSetting, getSecret, getTwoFactorPolicy } from "@/server/system-settings";
import { TelegramError, chatGone, telegramCall } from "@/server/telegram/api";

const password = z.string().min(12, "Use at least 12 characters.").max(128, "Use at most 128 characters.");

// ── Profile ─────────────────────────────────────────────────
export async function updateProfile(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize();
    const parsed = z.object({ name: requiredText("Name", 120), phone }).safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    if (parsed.data.name !== user.name) await auth.api.updateUser({ body: { name: parsed.data.name }, headers: await headers() });
    await prisma.$transaction(async (tx) => {
      const phoneChanged = await writeStaffPhone(tx, user.id, parsed.data.phone);
      await tx.driver.updateMany({ where: { userId: user.id, name: { not: parsed.data.name } }, data: { name: parsed.data.name } });
      // The audit log never holds the number itself.
      await audit(tx, { actorId: user.id, action: "user.profile", entityType: "user", entityId: user.id, summary: phoneChanged ? "Updated own profile (name, phone)" : "Updated own profile name", data: { phoneChanged } });
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Profile saved." };
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];

/** Seals and stores a staff phone number. Returns whether it changed. */
async function writeStaffPhone(tx: Tx, userId: string, value: string | null): Promise<boolean> {
  // A staff member's login (Settings → Staff): their number is on their staff row, in one place only.
  const member = await tx.driver.findUnique({ where: { userId }, select: { id: true, phoneSealed: true } });
  if (member) {
    if (openField(member.phoneSealed, FIELD.driverPhone) === value) return false;
    await tx.driver.update({ where: { id: member.id }, data: { phoneSealed: sealField(value, FIELD.driverPhone) } });
    // The staff Telegram link was proven with the old number.
    await tx.driverTelegramLink.deleteMany({ where: { driverId: member.id } });
    await tx.telegramLinkRequest.deleteMany({ where: { userId } });
    return true;
  }
  const before = await tx.staffProfile.findUnique({ where: { userId }, select: { phoneSealed: true } });
  if (openField(before?.phoneSealed, FIELD.userPhone) === value) return false;
  const phoneSealed = sealField(value, FIELD.userPhone);
  await tx.staffProfile.upsert({ where: { userId }, create: { userId, phoneSealed }, update: { phoneSealed } });
  // A waiting phone-share request was made with the old number.
  await tx.telegramLinkRequest.deleteMany({ where: { userId } });
  return true;
}

/** Whose photo a form changes: your own, or (Global Admin / Admin) an account you may manage. */
async function photoTarget(actor: CurrentUser, raw: FormDataEntryValue | null): Promise<{ id: string; name: string }> {
  const id = typeof raw === "string" && raw !== "" ? userId.parse(raw) : actor.id;
  if (id === actor.id) return { id: actor.id, name: actor.name };
  if (!USER_MANAGERS.includes(actor.role)) throw new AuthorizationError();
  return manageableTarget(actor, id);
}

// ── Staff photo (own, or an account you manage) ─────────────
export async function uploadStaffPhoto(_: FormState, formData: FormData): Promise<FormState> {
  let storedKey: string | null = null;
  try {
    const actor = await authorize();
    const target = await photoTarget(actor, formData.get("userId"));
    const file = formData.get("photo");
    if (!(file instanceof File) || file.size === 0) return { error: "Choose a photo.", fieldErrors: { photo: "Choose a photo." } };
    const prepared = await prepareStaffPhoto(file);
    storedKey = await storeFile(prepared);
    const key = storedKey;
    const previous = await prisma.$transaction(async (tx) => {
      const before = await tx.staffProfile.findUnique({ where: { userId: target.id }, select: { photoKey: true } });
      const now = new Date();
      await tx.staffProfile.upsert({ where: { userId: target.id }, create: { userId: target.id, photoKey: key, photoUpdatedAt: now }, update: { photoKey: key, photoUpdatedAt: now } });
      await audit(tx, {
        actorId: actor.id,
        action: "user.photo",
        entityType: "user",
        entityId: target.id,
        summary: target.id === actor.id ? "Changed own profile photo" : `Changed the profile photo of ${target.name}`,
        data: { sha256: prepared.sha256 },
      });
      return before?.photoKey ?? null;
    });
    storedKey = null;
    if (previous) await removeStoredFile(previous);
  } catch (err) {
    if (storedKey) await removeStoredFile(storedKey);
    if (err instanceof UploadRejected) return { error: err.message, fieldErrors: { photo: err.message } };
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Photo saved." };
}

export async function removeStaffPhoto(formData: FormData) {
  const actor = await authorize();
  const target = await photoTarget(actor, formData.get("userId"));
  const previous = await prisma.$transaction(async (tx) => {
    const before = await tx.staffProfile.findUnique({ where: { userId: target.id }, select: { photoKey: true } });
    if (!before?.photoKey) return null;
    await tx.staffProfile.update({ where: { userId: target.id }, data: { photoKey: null, photoUpdatedAt: null } });
    await audit(tx, { actorId: actor.id, action: "user.photo.remove", entityType: "user", entityId: target.id, summary: target.id === actor.id ? "Removed own profile photo" : `Removed the profile photo of ${target.name}` });
    return before.photoKey;
  });
  if (previous) await removeStoredFile(previous);
  revalidatePath("/", "layout");
}

/**
 * The signed-in person re-enters their own password before a sensitive step (a stolen session alone
 * is not enough). A locked account cannot try; a wrong password counts towards the sign-in lockout.
 */
async function confirmOwnPassword(user: CurrentUser, password: string): Promise<"ok" | "wrong" | "locked"> {
  if (await lockedUntil(user.email)) return "locked";
  const h = await headers();
  const confirmed = await auth.api.verifyPassword({ body: { password }, headers: h }).then(
    () => true,
    () => false,
  );
  if (confirmed) return "ok";
  await recordFailedSignIn(user.email, h.get("x-real-ip") ?? h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? null);
  return "wrong";
}

const PASSWORD_MESSAGES = {
  wrong: "Your password is incorrect.",
  locked: "Too many wrong passwords. Try again later.",
} as const;

// ── Telegram (own account) ──────────────────────────────────
/** A one-time t.me link that links the person's own Telegram chat. The code is shown once. */
export async function createTelegramLink(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize();
    const [username, token] = await Promise.all([getSetting("telegram.botUsername"), getSecret("telegram.botToken")]);
    if (!username || !token) return { error: "Telegram is not set up yet. Ask the Global Administrator to add the bot in System configuration." };
    // The password again: a stolen session alone must not be enough to link a chat for good.
    // Wrong passwords count towards the sign-in lockout, and a locked account cannot try here either.
    const pw = z.string().min(1, "Enter your password.").max(128).safeParse(formData.get("password"));
    if (!pw.success) return { error: "Enter your password.", fieldErrors: { password: "Enter your password." } };
    const check = await confirmOwnPassword(user, pw.data);
    if (check !== "ok") return { error: PASSWORD_MESSAGES[check], fieldErrors: { password: PASSWORD_MESSAGES[check] } };
    const { code } = await newLinkCode(user.id);
    await audit(prisma, { actorId: user.id, action: "telegram.link_code", entityType: "user", entityId: user.id, summary: "Created a Telegram link code" });
    return {
      ok: true,
      message: `Open the link on the phone that has Telegram and tap Start. It works once, for ${LINK_CODE_MINUTES} minutes.`,
      data: { link: `https://t.me/${username.replace(/^@/, "")}?start=${code}` },
    };
  } catch (err) {
    return errorState(err);
  }
}

/** Seconds between two test messages from the same person. */
const TEST_MESSAGE_GAP_S = 60;

/** Sends a test message to the person's own linked chat, so they can see that alerts will arrive. */
export async function sendTelegramTest(): Promise<FormState> {
  try {
    const user = await authorize();
    const link = await prisma.telegramLink.findUnique({ where: { userId: user.id } });
    if (!link) return { error: "Link Telegram first." };
    const account = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, banned: true, twoFactorEnabled: true } });
    if (!account || !telegramRole(account, await getTwoFactorPolicy())) return { error: "Your account cannot use Telegram right now (check two-step verification)." };
    const token = await getSecret("telegram.botToken");
    if (!token) return { error: "Telegram is not set up yet. Ask the Global Administrator to add the bot in System configuration." };
    const recent = await prisma.auditLog.findFirst({ where: { actorId: user.id, action: "telegram.test", createdAt: { gt: new Date(Date.now() - TEST_MESSAGE_GAP_S * 1000) } }, select: { id: true } });
    // Claimed atomically (one key per person and minute), so parallel clicks cannot all send.
    const claimed = recent ? { count: 0 } : await prisma.reminderLog.createMany({ data: [{ key: `tgtest:${user.id}:${Math.floor(Date.now() / 60_000)}` }], skipDuplicates: true });
    if (claimed.count === 0) return { error: "A test message was sent less than a minute ago. Check Telegram, or try again shortly." };
    await audit(prisma, { actorId: user.id, action: "telegram.test", entityType: "user", entityId: user.id, summary: "Sent a Telegram test message" });
    try {
      await telegramCall("sendMessage", { chat_id: link.chatId, text: `✅ Test message from Executive Suite for ${user.name}. Reminders and alerts will arrive in this chat.` }, { token });
    } catch (err) {
      if (chatGone(err)) {
        await dropTelegramLink(user.id, "the chat no longer accepts messages", user.id, prisma, false);
        revalidatePath("/", "layout");
        return { error: "Telegram says this chat no longer accepts messages (the bot was blocked or the chat deleted). The link has been removed: link Telegram again." };
      }
      console.error("Telegram test message failed:", err instanceof Error ? err.message : err);
      if (err instanceof TelegramError && err.code === 401) return { error: "Telegram rejected the bot token. Ask the Global Administrator to check it in System configuration." };
      return { error: "Telegram could not be reached. Try again in a minute." };
    }
    return { ok: true, message: "Sent. Check the chat with the bot in Telegram." };
  } catch (err) {
    return errorState(err);
  }
}

/**
 * Confirms a chat that shared the person's phone number with the bot: the password again, as for a
 * link code. The request must still be waiting and the account must still be allowed to use Telegram.
 */
export async function confirmTelegramRequest(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize();
    const pw = z.string().min(1, "Enter your password.").max(128).safeParse(formData.get("password"));
    if (!pw.success) return { error: "Enter your password.", fieldErrors: { password: "Enter your password." } };
    const check = await confirmOwnPassword(user, pw.data);
    if (check !== "ok") return { error: PASSWORD_MESSAGES[check], fieldErrors: { password: PASSWORD_MESSAGES[check] } };
    const account = await prisma.user.findUnique({ where: { id: user.id }, select: { role: true, banned: true, twoFactorEnabled: true } });
    if (!account || !telegramRole(account, await getTwoFactorPolicy())) return { error: "Your account cannot use Telegram right now (check two-step verification)." };
    const first = await prisma.telegramLinkRequest.findUnique({ where: { userId: user.id } });
    if (!first || first.expiresAt < new Date()) return { error: "There is no Telegram request waiting. Share your phone number with the bot again." };
    const chatId = await prisma.$transaction(async (tx) => {
      await lockTelegramChat(tx, first.chatId);
      // Read again under the lock: the request may have been confirmed, cancelled or replaced.
      const req = await tx.telegramLinkRequest.findUnique({ where: { userId: user.id } });
      if (!req || req.id !== first.id || req.expiresAt < new Date()) return null;
      await tx.telegramLinkRequest.delete({ where: { id: req.id } });
      // One chat per person and one person per chat: a new link replaces older ones.
      await tx.telegramLink.deleteMany({ where: { OR: [{ userId: user.id }, { chatId: req.chatId }] } });
      await tx.driverTelegramLink.deleteMany({ where: { chatId: req.chatId } });
      await tx.telegramLink.create({ data: { userId: user.id, chatId: req.chatId, telegramUserId: req.telegramUserId, username: req.username } });
      await audit(tx, { actorId: user.id, action: "telegram.link", entityType: "user", entityId: user.id, summary: `Linked Telegram by sharing their phone number, confirmed with password${req.username ? ` (@${req.username})` : ""}` });
      return req.chatId;
    });
    if (!chatId) return { error: "There is no Telegram request waiting. Share your phone number with the bot again." };
    const token = await getSecret("telegram.botToken");
    if (token) {
      await telegramCall("sendMessage", { chat_id: chatId, text: `✅ Linked to Executive Suite as ${user.name}. Type “today” or “tomorrow” for the schedule.` }, { token }).catch((err) => {
        console.error("Telegram confirmation message failed:", err instanceof Error ? err.message : err);
      });
    }
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Telegram linked." };
}

/** "Not me": the waiting phone-share request is thrown away. */
export async function cancelTelegramRequest() {
  const user = await authorize();
  await prisma.$transaction(async (tx) => {
    const res = await tx.telegramLinkRequest.deleteMany({ where: { userId: user.id } });
    if (res.count > 0) await audit(tx, { actorId: user.id, action: "telegram.request", entityType: "user", entityId: user.id, summary: "Refused a Telegram link request" });
  });
  revalidatePath("/", "layout");
}

export async function unlinkTelegram() {
  const user = await authorize();
  await prisma.$transaction(async (tx) => {
    const res = await tx.telegramLink.deleteMany({ where: { userId: user.id } });
    if (res.count > 0) await audit(tx, { actorId: user.id, action: "telegram.unlink", entityType: "user", entityId: user.id, summary: "Unlinked Telegram" });
  });
  revalidatePath("/", "layout");
}

/** An administrator removes someone's Telegram link (lost phone, suspected misuse). */
export async function adminUnlinkTelegram(formData: FormData) {
  const actor = await authorize(USER_MANAGERS);
  const target = await manageableTarget(actor, userId.parse(formData.get("userId")));
  await prisma.$transaction(async (tx) => {
    await dropTelegramLink(target.id, `removed by ${actor.name}`, actor.id, tx);
  });
  revalidatePath(`/settings/users/${target.id}`);
}

// ── Users (Global Admin, Admin/Lead PA) ─────────────────────
// Global Admin manages every account. Admin (Lead PA) manages only PA and Executive accounts.
// Nobody changes, blocks or resets their own account here (they use their own Settings page).
/** A real address: not the ones kept for deleted accounts and staff user names. */
const accountEmail = z
  .email("Enter a valid email address.")
  .max(200)
  .refine((v) => !v.toLowerCase().endsWith(`@${DELETED_EMAIL_DOMAIN}`) && !isUserNameLogin(v), "This email address cannot be used.");

const CreateUserSchema = z.object({
  name: requiredText("Name", 120),
  email: accountEmail,
  role: enumOf(ROLES, "role"),
  password,
});

const userId = z.string().min(1, "Unknown user.").max(100);

/** Loads an account the actor is allowed to change, or throws. */
async function manageableTarget(actor: CurrentUser, id: string) {
  if (id === actor.id) throw new AuthorizationError("Use your own Settings page to change your account.");
  const target = await prisma.user.findUnique({ where: { id }, select: { id: true, name: true, role: true, deletedAt: true } });
  if (!target || target.deletedAt) throw new AuthorizationError("Unknown user.");
  if (!canManageAccount(actor.role, target.role)) throw new AuthorizationError("Only a Global Administrator can change this account.");
  return target;
}

export async function saveStaffPhone(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(USER_MANAGERS);
    const parsed = z.object({ userId, phone }).safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const target = await manageableTarget(actor, parsed.data.userId);
    const changed = await prisma.$transaction(async (tx) => {
      const changed = await writeStaffPhone(tx, target.id, parsed.data.phone);
      if (changed) await audit(tx, { actorId: actor.id, action: "user.phone", entityType: "user", entityId: target.id, summary: `${parsed.data.phone ? "Updated" : "Removed"} the phone number of ${target.name}` });
      return changed;
    });
    revalidatePath("/", "layout");
    return { ok: true, message: changed ? "Phone saved." : "No change." };
  } catch (err) {
    return errorState(err);
  }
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
    // An Admin's limit is taken first and given back if the account cannot be made.
    await takeCreate(actor);
    try {
      const res = await auth.api.createUser({ body: { name, email: email.toLowerCase(), password: pw, role }, headers: await headers() });
      id = res.user.id;
    } catch (err) {
      await giveBackCreate(actor.role === "admin" ? actor.id : null);
      throw err;
    }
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
    const refused = await roleChangeRefused(actor, target, parsed.data.role);
    if (refused) return refused;
    await prisma.$transaction(async (tx) => {
      await lockAccountChanges(tx);
      await recheckTarget(tx, actor, target);
      await writeRole(tx, actor, target, parsed.data.role);
    });
    await afterRoleChange(actor, target);
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/settings/users");
  return { ok: true, message: "Role updated. The user was signed out and gets the new role at next sign-in." };
}

const STAFF_LOGIN_ROLE = "This is a staff member's login. The Global Administrator sets what it may do in Settings → Staff.";

/** Why this role may not be given (null: it may). */
async function roleChangeRefused(actor: CurrentUser, target: { id: string; role: string | null }, role: Role): Promise<FormState | null> {
  if (!assignableRoles(actor.role).includes(role)) return { error: "You cannot give this role.", fieldErrors: { role: "Not allowed for your role." } };
  if (await prisma.driver.findUnique({ where: { userId: target.id }, select: { id: true } })) return { error: STAFF_LOGIN_ROLE, fieldErrors: { role: "Set in Settings → Staff." } };
  if (target.role === "executive" && role !== "executive") {
    const linked = await prisma.executive.findUnique({ where: { userId: target.id }, select: { id: true } });
    if (linked) return { error: "This account is linked to an executive profile. Unlink it first (Settings → Executives).", fieldErrors: { role: "Linked to an executive profile." } };
  }
  return null;
}

/**
 * Under lockAccountChanges: the target still exists, the actor may still change it (a hand-over may
 * have happened), and its role is still the one the checks before the lock were made with.
 */
async function recheckTarget(tx: Tx, actor: CurrentUser, target: { id: string; role: string | null }) {
  const [me, t] = await Promise.all([
    tx.user.findUnique({ where: { id: actor.id }, select: { role: true, banned: true, deletedAt: true } }),
    tx.user.findUnique({ where: { id: target.id }, select: { role: true, name: true, deletedAt: true } }),
  ]);
  if (!me || me.banned || me.deletedAt || me.role !== actor.role) throw new AuthorizationError("Your role changed. Reload the page.");
  if (!t || t.deletedAt || !canManageAccount(me.role as Role, t.role)) throw new AuthorizationError("Only a Global Administrator can change this account.");
  if (t.role !== target.role) throw new AuthorizationError("This account was just changed by someone else. Reload the page and try again.");
  return t;
}

/** Inside the locked transaction: the new role, and the rights that belonged to the old one go. */
async function writeRole(tx: Tx, actor: CurrentUser, target: { id: string; name: string; role: string | null }, newRole: Role) {
  if (await tx.driver.findUnique({ where: { userId: target.id }, select: { id: true } })) throw new AuthorizationError(STAFF_LOGIN_ROLE);
  if (newRole !== "superadmin") await assertNotLastGlobalAdmin(tx, target.id, "This is the last Global Administrator. Make someone else Global Administrator first.");
  await tx.user.update({ where: { id: target.id }, data: { role: newRole } });
  // Extra rights do not follow a person into the Executive role.
  if (newRole === "executive") {
    const dropped = await tx.accessGrant.deleteMany({ where: { userId: target.id } });
    if (dropped.count > 0) await audit(tx, { actorId: actor.id, action: "user.grant", entityType: "user", entityId: target.id, summary: `${target.name}: may no longer change executive details (role changed)` });
  }
  // PA assignments belong to the PA role: they must not keep giving access under another role.
  if (target.role === "pa" && newRole !== "pa") {
    const res = await tx.executiveAssignment.deleteMany({ where: { userId: target.id } });
    if (res.count > 0) await audit(tx, { actorId: actor.id, action: "executive.pas", entityType: "user", entityId: target.id, summary: `${target.name} removed as PA from ${res.count} executive(s) (role changed)` });
  }
  await audit(tx, { actorId: actor.id, action: "user.role", entityType: "user", entityId: target.id, summary: `Role of ${target.name} changed to ${ROLE_LABELS[newRole]}; signed out everywhere` });
}

/** After the commit (the audit row is already written inside it): signed out everywhere, Telegram link ends. */
async function afterRoleChange(actor: CurrentUser, target: { id: string; name: string }) {
  await auth.api.revokeUserSessions({ body: { userId: target.id }, headers: await headers() });
  await dropTelegramLink(target.id, "role changed", actor.id);
}

// ── Edit a person (popup on Users and roles): name, phone and role in one form ──
// The form also sends what it showed (nameWas, phoneWas, roleWas). Only the fields this person
// changed are written, and a field someone else changed since the page was shown is refused, so an
// old page never quietly undoes another administrator's change.
export async function editUser(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(USER_MANAGERS);
    const parsed = z
      .object({
        userId,
        name: requiredText("Name", 120),
        nameWas: z.string().max(200),
        phone,
        phoneWas: phone,
        categoryId: optionalUuid,
        categoryWas: optionalUuid,
        role: enumOf(ROLES, "role").optional(),
        roleWas: enumOf(ROLES, "role").optional(),
      })
      .safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const d = parsed.data;
    const target = await manageableTarget(actor, d.userId);
    const wantsName = d.name !== d.nameWas.trim();
    const wantsPhone = formData.has("phone") && d.phone !== d.phoneWas;
    const wantsCategory = formData.has("categoryId") && d.categoryId !== d.categoryWas;
    const newCategory = wantsCategory && d.categoryId ? await prisma.staffCategory.findUnique({ where: { id: d.categoryId }, select: { name: true } }) : null;
    if (wantsCategory && d.categoryId && !newCategory) return { error: "Choose a category from the list.", fieldErrors: { categoryId: "Choose a category from the list." } };
    const newRole = d.role && d.roleWas && d.role !== d.roleWas ? d.role : null;
    if (newRole) {
      if (d.roleWas !== target.role) return { error: "This account was just changed by someone else. Reload the page and try again." };
      const refused = await roleChangeRefused(actor, target, newRole);
      if (refused) return refused;
    }
    const STALE = "This account was just changed by someone else. Reload the page and try again.";
    const changed = await prisma.$transaction(async (tx) => {
      await lockAccountChanges(tx);
      const now = await recheckTarget(tx, actor, target);
      if (wantsName && now.name.trim() !== d.nameWas.trim()) throw new AuthorizationError(STALE);
      if (wantsPhone) {
        const member = await tx.driver.findUnique({ where: { userId: target.id }, select: { phoneSealed: true } });
        const before = await tx.staffProfile.findUnique({ where: { userId: target.id }, select: { phoneSealed: true } });
        const phoneNow = member ? openField(member.phoneSealed, FIELD.driverPhone) : openField(before?.phoneSealed, FIELD.userPhone);
        if ((phoneNow ?? null) !== d.phoneWas) throw new AuthorizationError(STALE);
      }
      if (wantsCategory) {
        const before = await tx.staffProfile.findUnique({ where: { userId: target.id }, select: { categoryId: true } });
        if ((before?.categoryId ?? null) !== d.categoryWas) throw new AuthorizationError(STALE);
        await tx.staffProfile.upsert({ where: { userId: target.id }, create: { userId: target.id, categoryId: d.categoryId }, update: { categoryId: d.categoryId } });
      }
      if (wantsName) {
        await tx.user.update({ where: { id: target.id }, data: { name: d.name } });
        await tx.driver.updateMany({ where: { userId: target.id }, data: { name: d.name } });
      }
      const phoneChanged = wantsPhone ? await writeStaffPhone(tx, target.id, d.phone) : false;
      if (newRole) await writeRole(tx, actor, target, newRole);
      // An executive is not on the Staff list: no category (it would block removing the category unseen).
      if ((newRole ?? target.role) === "executive") await tx.staffProfile.updateMany({ where: { userId: target.id, categoryId: { not: null } }, data: { categoryId: null } });
      if (wantsName || phoneChanged || wantsCategory) {
        // The audit log never holds the number itself.
        await audit(tx, {
          actorId: actor.id,
          action: "user.edit",
          entityType: "user",
          entityId: target.id,
          summary: `Edited ${target.name}${wantsName ? ` (name: ${d.name})` : ""}${phoneChanged ? "; phone changed" : ""}${wantsCategory ? `; category: ${newCategory?.name ?? "none"}` : ""}`,
          data: { nameChanged: wantsName, phoneChanged, categoryChanged: wantsCategory },
        });
      }
      return wantsName || phoneChanged || wantsCategory || !!newRole;
    });
    if (newRole) await afterRoleChange(actor, target);
    revalidatePath("/", "layout");
    return { ok: true, message: !changed ? "No change." : newRole ? "Saved. They were signed out and get the new role at next sign-in." : "Saved." };
  } catch (err) {
    return errorState(err);
  }
}

export async function resetUserPassword(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(USER_MANAGERS);
    const parsed = z.object({ userId, newPassword: password }).safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const target = await manageableTarget(actor, parsed.data.userId);
    await auth.api.setUserPassword({ body: { userId: target.id, newPassword: parsed.data.newPassword }, headers: await headers() });
    await clearLockout(target.id);
    await auth.api.revokeUserSessions({ body: { userId: target.id }, headers: await headers() });
    await dropTelegramLink(target.id, "password reset by an administrator", actor.id);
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
  if (blocked === "true") {
    await prisma.$transaction(async (tx) => {
      await lockAccountChanges(tx);
      await assertNotLastGlobalAdmin(tx, target.id, "This is the last Global Administrator and cannot be blocked.");
      await tx.user.update({ where: { id: target.id }, data: { banned: true, banReason: "Blocked by administrator", banExpires: null } });
    });
    await auth.api.revokeUserSessions({ body: { userId: target.id }, headers: await headers() });
    await dropTelegramLink(target.id, "account blocked", actor.id);
  }
  else await auth.api.unbanUser({ body: { userId: target.id }, headers: await headers() });
  await audit(prisma, { actorId: actor.id, action: blocked === "true" ? "user.block" : "user.unblock", entityType: "user", entityId: target.id, summary: `${target.name}: account ${blocked === "true" ? "blocked" : "unblocked"}` });
  revalidatePath("/settings/users");
}

// ── Invitations (Global Admin, Admin/Lead PA) ──────────────
// A one-time link (3 days) lets the person choose their own password. The link is shown once
// to the administrator and, when email is set up, also emailed. Only its hash is stored.
const InviteSchema = z.object({
  name: requiredText("Name", 120),
  email: accountEmail,
  role: enumOf(ROLES, "role"),
});

export async function createInvitation(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(USER_MANAGERS);
    const parsed = InviteSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { name, role } = parsed.data;
    const email = parsed.data.email.toLowerCase();
    if (!assignableRoles(actor.role).includes(role)) return { error: "You cannot invite someone with this role.", fieldErrors: { role: "Not allowed for your role." } };
    if (await prisma.user.findUnique({ where: { email }, select: { id: true } })) return { error: "A user with this email already exists.", fieldErrors: { email: "Already in use." } };
    const base = process.env.BETTER_AUTH_URL;
    if (!base) return { error: "BETTER_AUTH_URL is not set on the server, so a link cannot be made." };
    const { token, tokenHash } = newInviteToken();
    const expiresAt = new Date(Date.now() + INVITE_DAYS * 86_400_000);
    await prisma.$transaction(async (tx) => {
      // One open invitation per email: a new one replaces the old (whoever made it gets it back).
      const replaced = await tx.invitation.findMany({ where: { email, acceptedAt: null, revokedAt: null }, select: { id: true, createdById: true } });
      await tx.invitation.updateMany({ where: { id: { in: replaced.map((r) => r.id) } }, data: { revokedAt: new Date() } });
      for (const r of replaced) await giveBackCreate(r.createdById, tx);
      await takeCreate(actor, tx);
      const inv = await tx.invitation.create({ data: { email, name, role, tokenHash, expiresAt, createdById: actor.id } });
      await audit(tx, { actorId: actor.id, action: "user.invite", entityType: "user", entityId: inv.id, summary: `Invited ${name} (${email}) as ${ROLE_LABELS[role]}` });
    });
    const link = new URL(`/invite/${token}`, base).toString();
    let emailed = false;
    if (await emailConfigured()) {
      try {
        await sendMail({
          to: email,
          subject: "Your Executive Suite account",
          text: `Hello ${name},\n\n${actor.name} has invited you to Executive Suite as ${ROLE_LABELS[role]}. To choose your password and start, open this link within ${INVITE_DAYS} days:\n\n${link}\n\nThe link works once. If you were not expecting this, ignore this email.\n`,
        });
        emailed = true;
      } catch (err) {
        console.error("Invitation email failed:", err instanceof Error ? err.message : err);
      }
    }
    revalidatePath("/settings/users");
    return {
      ok: true,
      message: emailed ? `Invitation emailed to ${email}. You can also share the link below (shown only now).` : "Share this link with them privately (it is shown only now and works once, for 3 days).",
      data: { link },
    };
  } catch (err) {
    return errorState(err);
  }
}

export async function revokeInvitation(formData: FormData) {
  const actor = await authorize(USER_MANAGERS);
  const { id } = z.object({ id: z.uuid() }).parse(formObject(formData));
  const inv = await prisma.invitation.findUnique({ where: { id } });
  if (!inv || !canManageAccount(actor.role, inv.role)) throw new AuthorizationError("Only a Global Administrator can cancel this invitation.");
  await prisma.$transaction(async (tx) => {
    const res = await tx.invitation.updateMany({ where: { id, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
    // Cancelled before anyone used it: it no longer counts towards its maker's limit.
    if (res.count > 0) await giveBackCreate(inv.createdById, tx);
    await audit(tx, { actorId: actor.id, action: "user.invite.revoke", entityType: "user", entityId: id, summary: `Cancelled invitation for ${inv.name} (${inv.email})` });
  });
  revalidatePath("/settings/users");
}

// For a lost phone: removes the authenticator secret and backup codes and signs the user out.
// If the organisation requires two-step verification, they set it up again at next sign-in.
// The administrator re-enters their own password first (a stolen session alone is not enough);
// wrong passwords count towards the administrator's own sign-in lockout.
export async function resetUserTwoFactor(_: FormState, formData: FormData): Promise<FormState> {
  let targetId: string;
  try {
    const actor = await authorize(USER_MANAGERS);
    const parsed = z.object({ userId, adminPassword: z.string().min(1, "Enter your password.").max(128) }).safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const target = await manageableTarget(actor, parsed.data.userId);
    const check = await confirmOwnPassword(actor, parsed.data.adminPassword);
    if (check !== "ok") return { error: PASSWORD_MESSAGES[check], fieldErrors: { adminPassword: PASSWORD_MESSAGES[check] } };
    await prisma.$transaction(async (tx) => {
      await tx.twoFactor.deleteMany({ where: { userId: target.id } });
      await tx.user.update({ where: { id: target.id }, data: { twoFactorEnabled: false } });
      await dropTelegramLink(target.id, "two-step verification reset", actor.id, tx);
      await audit(tx, { actorId: actor.id, action: "user.2fa.reset", entityType: "user", entityId: target.id, summary: `Two-step verification of ${target.name} reset; signed out everywhere` });
    });
    await auth.api.revokeUserSessions({ body: { userId: target.id }, headers: await headers() });
    targetId = target.id;
  } catch (err) {
    return errorState(err);
  }
  revalidatePath(`/settings/users/${targetId}`);
  return { ok: true, message: "Two-step verification was reset. They were signed out and set it up again at next sign-in." };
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
    // Executive details: the Global Administrator, and people a Global Administrator allowed.
    const user = await authorize(MANAGERS);
    if (!user.canEditExecutives) throw new AuthorizationError("Only a Global Administrator, or someone they allowed, can change executive details.");
    const parsed = ExecutiveSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const { id, ...data } = parsed.data;
    const managesAccounts = USER_MANAGERS.includes(user.role);
    // Adding an executive, and choosing which login sees their schedule, are account decisions:
    // Global Administrator and Admin only. Others with the right edit the details of executives they see.
    if (!id && !managesAccounts) throw new AuthorizationError("Only a Global Administrator or an Admin can add an executive.");
    const existing = id ? await prisma.executive.findUnique({ where: { id }, select: { userId: true, user: { select: { name: true } } } }) : null;
    if (id) {
      await assertExecutiveVisible(user, id);
      if (!existing) return { error: "This executive no longer exists." };
    }
    if (!managesAccounts) data.userId = existing?.userId ?? null;
    if (data.userId && data.userId !== existing?.userId) {
      const linked = await prisma.user.findUnique({ where: { id: data.userId }, include: { executiveProfile: true } });
      if (!linked || linked.deletedAt || linked.role !== "executive") return { error: "Only an account with the Executive role can be linked.", fieldErrors: { userId: "Choose an Executive account." } };
      if (linked.executiveProfile && linked.executiveProfile.id !== id) return { error: "That account is already linked to another executive.", fieldErrors: { userId: "Already linked." } };
    }
    const loginChange =
      (existing?.userId ?? null) === data.userId
        ? ""
        : `; login ${existing?.user?.name ?? "none"} → ${data.userId ? ((await prisma.user.findUnique({ where: { id: data.userId }, select: { name: true } }))?.name ?? "?") : "none"}`;
    await prisma.$transaction(async (tx) => {
      if (id) {
        await tx.executive.update({ where: { id }, data });
        await audit(tx, { actorId: user.id, action: "executive.update", entityType: "executive", entityId: id, summary: `Updated executive ${data.name}${loginChange}` });
      } else {
        const e = await tx.executive.create({ data });
        await audit(tx, { actorId: user.id, action: "executive.create", entityType: "executive", entityId: e.id, summary: `Added executive ${data.name}${loginChange}` });
      }
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect("/settings/executives");
}

// ── PA assignment (administrators) ──────────────────────────────
// A PA sees only the executives assigned to them. One primary PA, any number of backups.
export async function saveExecutivePas(_: FormState, formData: FormData): Promise<FormState> {
  let executiveId: string;
  try {
    const user = await authorize(USER_MANAGERS);
    const parsed = z
      .object({
        executiveId: uuid,
        primary: z.string().max(100).optional().transform((v) => v || null),
        backups: z.array(z.string().min(1).max(100)).max(50),
      })
      .safeParse({ executiveId: formData.get("executiveId"), primary: formData.get("primary") ?? "", backups: formData.getAll("backups").map(String) });
    if (!parsed.success) return zodErrors(parsed.error);
    const { primary } = parsed.data;
    executiveId = parsed.data.executiveId;
    const backups = [...new Set(parsed.data.backups)].filter((b) => b !== primary);
    const wanted = [...(primary ? [primary] : []), ...backups];

    const exec = await prisma.executive.findUnique({ where: { id: executiveId }, select: { name: true } });
    if (!exec) return { error: "This executive no longer exists." };
    const pas = await prisma.user.findMany({ where: { id: { in: wanted } }, select: { id: true, name: true, role: true, banned: true } });
    if (pas.length !== wanted.length || pas.some((p) => p.role !== "pa" || p.banned)) {
      return { error: "Choose active PA accounts only.", fieldErrors: { primary: "Choose an active PA." } };
    }
    const name = (id: string) => pas.find((p) => p.id === id)?.name ?? "?";
    await prisma.$transaction(async (tx) => {
      // Accounts are locked, and roles and links read again: a login changed at this moment is seen.
      await lockAccountChanges(tx);
      const me = await tx.user.findUnique({ where: { id: user.id }, select: { role: true, banned: true, deletedAt: true } });
      if (!me || me.banned || me.deletedAt || me.role !== user.role) throw new AuthorizationError("Your account changed. Sign in again.");
      const before = await tx.executiveAssignment.findMany({ where: { executiveId }, select: { userId: true, role: true } });
      const now = await tx.user.findMany({ where: { id: { in: [...wanted, ...before.map((b) => b.userId)] } }, select: { id: true, name: true, role: true, banned: true, staffMember: { select: { id: true } } } });
      if (wanted.some((id) => !now.some((u) => u.id === id && u.role === "pa" && !u.banned))) throw new AuthorizationError("Someone just changed one of these accounts. Reload the page and try again.");
      if (user.role !== "superadmin") {
        // A login given on the Staff page is decided by the Global Administrator, executives included.
        // A blocked one is not on the form, so it may drop off: that only takes access away.
        const was = (id: string) => before.find((b) => b.userId === id)?.role ?? null;
        const will = (id: string) => (id === primary ? "PRIMARY" : backups.includes(id) ? "BACKUP" : null);
        const changed = now.find((u) => u.staffMember && !u.banned && was(u.id) !== will(u.id));
        if (changed) throw new AuthorizationError(`Only the Global Administrator can change which executives ${changed.name} works for (Settings → Staff).`);
      }
      await tx.executiveAssignment.deleteMany({ where: { executiveId } });
      await tx.executiveAssignment.createMany({
        data: [...(primary ? [{ executiveId, userId: primary, role: "PRIMARY" as const }] : []), ...backups.map((userId) => ({ executiveId, userId, role: "BACKUP" as const }))],
      });
      await audit(tx, {
        actorId: user.id,
        action: "executive.pas",
        entityType: "executive",
        entityId: executiveId,
        summary: `PAs for ${exec.name}: primary ${primary ? name(primary) : "none"}; backup ${backups.length ? backups.map(name).join(", ") : "none"}`,
      });
    });
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "PAs saved. They see this executive's schedule from now on; others no longer do." };
}

// ── Delete an account (Global Admin; Admin for PA and Executive accounts, within their limit) ──
// The administrator re-enters their own password (a stolen session alone is not enough).
export async function deleteUser(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(USER_MANAGERS);
    const parsed = z.object({ userId, adminPassword: z.string().min(1, "Enter your password.").max(128) }).safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const target = await manageableTarget(actor, parsed.data.userId);
    const check = await confirmOwnPassword(actor, parsed.data.adminPassword);
    if (check !== "ok") return { error: PASSWORD_MESSAGES[check], fieldErrors: { adminPassword: PASSWORD_MESSAGES[check] } };
    const out = await prisma.$transaction((tx) => deleteAccount(tx, actor, target));
    if (out.photoKey) await removeStoredFile(out.photoKey).catch(() => {});
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect("/settings/users?deleted=1");
}

// ── Hand over the Global Administrator role (there is only one) ──
// The Global Administrator gives the role to an active Admin (Lead PA) or PA and becomes Admin
// (Lead PA) themselves. Own password again; both are signed out everywhere and their Telegram
// links end (as on any role change).
export async function handOverGlobalAdmin(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(SYSTEM_ADMINS);
    const parsed = z.object({ userId, adminPassword: z.string().min(1, "Enter your password.").max(128) }).safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const target = await manageableTarget(actor, parsed.data.userId);
    if (target.role !== "admin" && target.role !== "pa") return { error: "Only an Admin (Lead PA) or a PA can become the Global Administrator." };
    const check = await confirmOwnPassword(actor, parsed.data.adminPassword);
    if (check !== "ok") return { error: PASSWORD_MESSAGES[check], fieldErrors: { adminPassword: PASSWORD_MESSAGES[check] } };
    await prisma.$transaction(async (tx) => {
      await lockAccountChanges(tx);
      // Read both again under the lock: a parallel hand-over, block or delete wins only once.
      const [me, them] = await Promise.all([
        tx.user.findUnique({ where: { id: actor.id }, select: { role: true, banned: true, deletedAt: true } }),
        tx.user.findUnique({ where: { id: target.id }, select: { name: true, role: true, banned: true, deletedAt: true } }),
      ]);
      if (!me || me.role !== "superadmin" || me.banned || me.deletedAt) throw new AuthorizationError("You are no longer the Global Administrator.");
      if (await tx.driver.findUnique({ where: { userId: target.id }, select: { id: true } })) throw new AuthorizationError(STAFF_LOGIN_ROLE);
      if (!them || them.deletedAt || them.banned || (them.role !== "admin" && them.role !== "pa")) throw new AuthorizationError("This account cannot become the Global Administrator now.");
      // Demote first: the database allows only one Global Administrator (one_global_admin index).
      await tx.user.update({ where: { id: actor.id }, data: { role: "admin" } });
      await tx.user.update({ where: { id: target.id }, data: { role: "superadmin" } });
      // PA assignments belong to the PA role; the Global Administrator sees every executive anyway.
      const pas = them.role === "pa" ? await tx.executiveAssignment.deleteMany({ where: { userId: target.id } }) : { count: 0 };
      // Admin limits and extra rights do not travel with the role.
      const limits = await tx.accountLimit.deleteMany({ where: { userId: target.id } });
      const grants = await tx.accessGrant.deleteMany({ where: { userId: target.id } });
      // Both sign in again with their new role.
      await tx.session.deleteMany({ where: { userId: { in: [actor.id, target.id] } } });
      await dropTelegramLink(target.id, "role changed", actor.id, tx);
      await dropTelegramLink(actor.id, "role changed", actor.id, tx);
      await audit(tx, { actorId: actor.id, action: "user.handover", entityType: "user", entityId: target.id, summary: `${actor.name} handed the Global Administrator role to ${them.name} and is now Admin (Lead PA, no account limits); both signed out everywhere${pas.count ? `; removed as PA from ${pas.count} executive(s)` : ""}${limits.count ? "; Admin limits removed" : ""}${grants.count ? "; extra permissions removed" : ""}` });
    });
    // Clear this browser's session cookie too (the rows are gone; this ends the 60-second cookie cache).
    await auth.api.signOut({ headers: await headers() }).catch(() => {});
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect("/login");
}

// ── Limits for an Admin (Lead PA): set by a Global Administrator ──
const limitField = z
  .string()
  .trim()
  .max(4)
  .transform((v, ctx) => {
    if (v === "") return null;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 1000) {
      ctx.addIssue({ code: "custom", message: "Enter a whole number from 0 to 1000, or leave empty for no limit." });
      return z.NEVER;
    }
    return n;
  });

export async function setAccountLimits(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(SYSTEM_ADMINS);
    const parsed = z.object({ userId, createLimit: limitField, deleteLimit: limitField }).safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const target = await manageableTarget(actor, parsed.data.userId);
    if (target.role !== "admin") return { error: "Limits apply to Admin (Lead PA) accounts only." };
    const { createLimit, deleteLimit } = parsed.data;
    const text = (n: number | null) => (n === null ? "no limit" : String(n));
    await prisma.$transaction(async (tx) => {
      await tx.accountLimit.upsert({
        where: { userId: target.id },
        create: { userId: target.id, createLimit, deleteLimit, updatedById: actor.id },
        update: { createLimit, deleteLimit, updatedById: actor.id },
      });
      await audit(tx, { actorId: actor.id, action: "user.limits", entityType: "user", entityId: target.id, summary: `Limits for ${target.name}: create ${text(createLimit)}, delete ${text(deleteLimit)}` });
    });
    revalidatePath(`/settings/users/${target.id}`);
  } catch (err) {
    return errorState(err);
  }
  return { ok: true, message: "Limits saved." };
}

// ── Extra rights (Global Administrator) ──
export async function setExecutiveGrant(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const actor = await authorize(SYSTEM_ADMINS);
    const parsed = z.object({ userId, allowed: z.enum(["true", "false"]) }).safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const target = await manageableTarget(actor, parsed.data.userId);
    if (target.role !== "admin" && target.role !== "pa") return { error: "Only an Admin (Lead PA) or a PA can be given this." };
    const allowed = parsed.data.allowed === "true";
    await prisma.$transaction(async (tx) => {
      if (allowed) {
        await tx.accessGrant.upsert({ where: { userId_kind: { userId: target.id, kind: "EDIT_EXECUTIVES" } }, create: { userId: target.id, kind: "EDIT_EXECUTIVES", grantedById: actor.id }, update: {} });
      } else {
        await tx.accessGrant.deleteMany({ where: { userId: target.id, kind: "EDIT_EXECUTIVES" } });
      }
      await audit(tx, { actorId: actor.id, action: "user.grant", entityType: "user", entityId: target.id, summary: `${target.name} ${allowed ? "may now" : "may no longer"} add and edit executive profiles` });
    });
    revalidatePath("/", "layout");
  } catch (err) {
    return errorState(err);
  }
  return { ok: true, message: "Saved." };
}
