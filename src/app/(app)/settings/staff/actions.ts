"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { AuthorizationError, authorize } from "@/lib/authz";
import { USER_MANAGERS, canManageAccount, type Role } from "@/lib/permissions";
import { lockAccountChanges } from "@/server/accounts";
import { dropTelegramLink } from "@/server/telegram/links";
import { staffChats } from "@/server/telegram/staff-chats";
import { sendTestMessage } from "@/server/telegram/test-message";
import { getSecret } from "@/server/system-settings";
import { langOrNull } from "@/lib/tg-lang";
import { getDictionary } from "@/i18n/server";
import { FIELD, openField, sealField } from "@/lib/field-crypto";
import { enumOf, errorState, formObject, optionalDate, optionalText, optionalUuid, phone, requiredText, zodErrors, type FormState } from "@/lib/forms";

// Settings → Staff: staff without a login (drivers, gunmen, assistants…), added and edited by the
// Global Administrator and Admins (Lead PA). The category decides the rest: a licence number and
// date when it has a licence name, personal/relief and the driver lists when it drives.
// Phone and licence numbers are stored encrypted and never written to the audit log. A Telegram
// link (made when they share their own number with the bot) ends when the number changes or they
// stop working here.

/** Why a login is blocked when its person is marked as no longer working here. */
const NOT_WORKING_HERE = "No longer works here";

const StaffSchema = z.object({
  id: optionalUuid,
  categoryId: z.uuid("Choose a category."),
  name: requiredText("Name", 120),
  phone,
  kind: enumOf(["PERSONAL", "RELIEF"] as const, "driver type").optional(),
  licenceNumber: optionalText(30),
  licenceExpiry: optionalDate("Licence valid until"),
  notes: optionalText(1000),
  active: z
    .string()
    .optional()
    .transform((v) => v === "on"),
  /** When the form was shown (edit only): a save on top of someone else's newer change is refused. */
  shownAt: z.string().max(40).optional(),
});

/** Their name, phone and work here carry over to their login: one that is an Admin's is the Global Administrator's to change. */
function assertMayChange(actor: Role, login: { role: string | null } | null) {
  if (login && login.role !== "staff" && !canManageAccount(actor, login.role)) throw new AuthorizationError("This person works as an Admin. Contact an admin to change their details.");
}

export async function saveStaffMember(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(USER_MANAGERS);
    const parsed = StaffSchema.safeParse(formObject(formData));
    if (!parsed.success) return zodErrors(parsed.error);
    const v = parsed.data;
    await prisma.$transaction(async (tx) => {
      if (v.id) await lockAccountChanges(tx); // their login may follow, and its role must not change meanwhile
      // The category is read under a share lock: a change to it (drives, licence) waits for this
      // save, and this save sees a change that came first, so "isDriver" never drifts from it.
      const [category] = await tx.$queryRaw<{ id: string; name: string; licenceLabel: string | null; drives: boolean }[]>`
        SELECT id, name, "licenceLabel", drives FROM staff_categories WHERE id = ${v.categoryId}::uuid FOR SHARE`;
      if (!category) throw new Error("category");
      const hasLicence = Boolean(category.licenceLabel);
      const data = {
        name: v.name,
        categoryId: category.id,
        isDriver: category.drives,
        phoneSealed: sealField(v.phone, FIELD.driverPhone),
        kind: category.drives ? (v.kind ?? "PERSONAL") : "PERSONAL",
        // Licence details only for a category with a licence; others keep none.
        licenceNumberSealed: hasLicence ? sealField(v.licenceNumber, FIELD.driverLicence) : null,
        licenceExpiry: hasLicence ? v.licenceExpiry : null,
        notes: v.notes,
        // A new person is active; the box is shown only when editing.
        active: v.id ? v.active : true,
      } as const;
      if (!v.id) {
        const d = await tx.driver.create({ data });
        await audit(tx, { actorId: user.id, action: "driver.create", entityType: "driver", entityId: d.id, summary: `Added ${category.name} ${data.name}` });
        return;
      }
      const before = await tx.driver.findUnique({ where: { id: v.id }, include: { telegramLink: { select: { id: true } }, category: { select: { name: true } }, user: { select: { role: true } } } });
      if (!before) throw new Error("missing");
      if (v.shownAt !== before.updatedAt.toISOString()) throw new Error("stale");
      assertMayChange(user.role, before.user);
      await tx.driver.update({ where: { id: v.id }, data });
      // Someone who no longer drives (or works here) is no longer any vehicle's usual driver.
      if (!data.active || !data.isDriver) await tx.vehicle.updateMany({ where: { defaultDriverId: v.id }, data: { defaultDriverId: null } });
      const phoneChanged = openField(before.phoneSealed, FIELD.driverPhone) !== (v.phone ?? null);
      // The Telegram link was proven with the old number: a new number (or leaving) ends it.
      const endLink = Boolean(before.telegramLink) && (phoneChanged || !data.active);
      // Their login follows: same name; blocked and signed out when they no longer work here, and
      // given back when they return (only a block made here, never one by an administrator).
      if (before.userId) {
        if (before.name !== data.name) await tx.user.update({ where: { id: before.userId }, data: { name: data.name } });
        if (before.active && !data.active) {
          await tx.user.updateMany({ where: { id: before.userId, OR: [{ banned: false }, { banned: null }] }, data: { banned: true, banReason: NOT_WORKING_HERE, banExpires: null } });
          await tx.session.deleteMany({ where: { userId: before.userId } });
          await dropTelegramLink(before.userId, "no longer works here", user.id, tx);
        }
        if (!before.active && data.active) await tx.user.updateMany({ where: { id: before.userId, banReason: NOT_WORKING_HERE }, data: { banned: false, banReason: null } });
      }
      if (endLink) await tx.driverTelegramLink.deleteMany({ where: { driverId: v.id } });
      // A request made with the old number can no longer be confirmed.
      if (phoneChanged && before.userId) await tx.telegramLinkRequest.deleteMany({ where: { userId: before.userId } });
      const hadLicence = Boolean(before.licenceNumberSealed || before.licenceExpiry);
      const changed = [
        before.name !== data.name && "name",
        phoneChanged && "phone",
        before.categoryId !== data.categoryId && `category: ${category.name}`,
        data.isDriver && before.kind !== data.kind && (data.kind === "RELIEF" ? "relief driver" : "personal driver"),
        // The new category has no licence: say the old licence details were removed.
        !hasLicence && hadLicence && "licence details removed",
        hasLicence && openField(before.licenceNumberSealed, FIELD.driverLicence) !== (v.licenceNumber ?? null) && "licence number",
        hasLicence && before.licenceExpiry?.getTime() !== data.licenceExpiry?.getTime() && "licence date",
        before.active !== data.active && (data.active ? "made active" : "made inactive"),
        endLink && "Telegram link ended",
        before.userId && before.active !== data.active && (data.active ? "login given back" : "login blocked"),
      ].filter(Boolean);
      await audit(tx, { actorId: user.id, action: "driver.update", entityType: "driver", entityId: v.id, summary: `Updated ${data.name}${changed.length ? ` (${changed.join(", ")})` : ""}` });
    });
  } catch (err) {
    if (err instanceof Error && err.message === "category") return { error: "Choose a category.", fieldErrors: { categoryId: "Choose a category." } };
    if (err instanceof Error && err.message === "missing") return { error: "This person is no longer on the list." };
    if (err instanceof Error && err.message === "stale") return { error: "Someone changed this person while you were editing. Reload the page and try again." };
    return errorState(err);
  }
  revalidatePath("/", "layout");
  redirect("/settings/staff");
}

/** Ends a staff member's Telegram link (lost phone, left the job). */
export async function endStaffTelegram(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(USER_MANAGERS);
    const parsed = z.object({ id: z.uuid() }).safeParse(formObject(formData));
    if (!parsed.success) return { error: "Choose a valid person." };
    const done = await prisma.$transaction(async (tx) => {
      const link = await tx.driverTelegramLink.findUnique({ where: { driverId: parsed.data.id }, include: { driver: { select: { name: true, userId: true, user: { select: { role: true } } } } } });
      if (!link) return false;
      assertMayChange(user.role, link.driver.user);
      await tx.driverTelegramLink.delete({ where: { id: link.id } });
      if (link.driver.userId) await tx.telegramLinkRequest.deleteMany({ where: { userId: link.driver.userId } });
      await audit(tx, { actorId: user.id, action: "driver.telegram", entityType: "driver", entityId: parsed.data.id, summary: `Ended the Telegram link of ${link.driver.name}` });
      return true;
    });
    if (!done) return { error: "There is no Telegram link to end." };
  } catch (err) {
    return errorState(err);
  }
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * The office sends a test message to a staff member's chat (their own, or their PA/Admin login's),
 * with "I got it" under it; the tap shows on this page. Same limits as editing the person.
 */
export async function sendStaffTelegramTest(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(USER_MANAGERS);
    const dict = await getDictionary();
    const t = dict.account.telegram;
    const id = z.uuid().safeParse(formData.get("id"));
    if (!id.success) return { error: "Choose a valid person." };
    const d = await prisma.driver.findUnique({ where: { id: id.data }, select: { id: true, name: true, userId: true, user: { select: { role: true } } } });
    if (!d) return { error: "Choose a valid person." };
    assertMayChange(user.role, d.user);
    const [chat] = await staffChats(d.id);
    if (!chat) return { error: (await prisma.driverTelegramLink.count({ where: { driverId: d.id } })) || d.userId ? dict.staff.telegramNoChat : t.testNoLink };
    const token = await getSecret("telegram.botToken");
    if (!token) return { error: t.testNoBot };
    const sent = await sendTestMessage({ owner: { driverId: d.id, userId: d.userId }, actorId: user.id, chatId: chat.chatId, name: d.name, lang: chat.lang, token, summary: `Sent a Telegram test message to ${d.name}` });
    if (sent === "gone") {
      // Like the worker: a chat that blocked the bot is let go, and the office links it again.
      if (chat.office && d.userId) await dropTelegramLink(d.userId, "the chat no longer accepts messages", user.id, prisma, false);
      else await prisma.$transaction(async (tx) => {
        const res = await tx.driverTelegramLink.deleteMany({ where: { id: chat.linkId } });
        if (res.count) await audit(tx, { actorId: user.id, action: "driver.telegram", entityType: "driver", entityId: d.id, summary: `Ended the Telegram link of ${d.name}: the chat no longer accepts messages` });
      });
      revalidatePath("/", "layout");
      return { error: t.testGone };
    }
    revalidatePath(`/settings/staff/${d.id}`);
    if (sent === "too-soon") return { error: t.testTooSoon };
    if (sent === "bad-token") return { error: t.testBadToken };
    if (sent === "unreachable") return { error: t.testUnreachable };
    return { ok: true, message: dict.staff.telegramTestSent };
  } catch (err) {
    return errorState(err);
  }
}

/**
 * The language of a staff member's Telegram messages, set by the office. With a login it is the
 * account's own choice (one value per person); an Admin login only by the Global Administrator.
 */
export async function saveStaffTelegramLanguage(_: FormState, formData: FormData): Promise<FormState> {
  try {
    const user = await authorize(USER_MANAGERS);
    const t = (await getDictionary()).account.telegram;
    const id = z.uuid().safeParse(formData.get("id"));
    const lang = langOrNull(formData.get("language"));
    if (!id.success || !lang) return { error: t.langPick };
    const done = await prisma.$transaction(async (tx) => {
      const person = await tx.driver.findUnique({ where: { id: id.data }, select: { name: true, userId: true, user: { select: { role: true, deletedAt: true } } } });
      if (!person) return false;
      const login = person.user && !person.user.deletedAt ? person.user : null;
      assertMayChange(user.role, login);
      if (login && person.userId) await tx.user.update({ where: { id: person.userId }, data: { telegramLanguage: lang } });
      else await tx.driver.update({ where: { id: id.data }, data: { telegramLanguage: lang } });
      await audit(tx, { actorId: user.id, action: "driver.telegram_language", entityType: "driver", entityId: id.data, summary: `Telegram language of ${person.name}: ${lang}` });
      return true;
    });
    if (!done) return { error: "This person no longer exists." };
    revalidatePath("/", "layout");
    return { ok: true, message: t.langSaved };
  } catch (err) {
    return errorState(err);
  }
}
