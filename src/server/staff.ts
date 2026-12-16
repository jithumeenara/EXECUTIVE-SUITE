import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { ATTACHMENT_MAX_BYTES, detectAttachmentKind } from "@/lib/attachment-rules";
import { visibleExecutiveIds, type CurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { FIELD, openField } from "@/lib/field-crypto";
import { USER_MANAGERS } from "@/lib/permissions";
import { UploadRejected, virusScan, type PreparedFile } from "@/server/attachments";

// Staff phone numbers and photos (Settings → Profile, Users). The phone is sealed like a driver's;
// the photo is decoded and re-encoded as a small square JPEG, which drops EXIF/GPS and anything hidden
// in the file, and is served only by /api/users/[id]/photo to people allowed to see that person.

export const STAFF_PHOTO_PX = 512;

/** Checks and cleans a profile photo. Throws UploadRejected with a message for the user. */
export async function prepareStaffPhoto(file: File): Promise<PreparedFile> {
  if (file.size === 0) throw new UploadRejected("The file is empty.");
  if (file.size > ATTACHMENT_MAX_BYTES) throw new UploadRejected("The photo is larger than 5 MB.");
  const input = Buffer.from(await file.arrayBuffer());
  if (input.length > ATTACHMENT_MAX_BYTES) throw new UploadRejected("The photo is larger than 5 MB.");
  const kind = detectAttachmentKind(input);
  if (!kind || kind === "pdf") throw new UploadRejected("Choose a JPG, PNG or WebP photo.");
  let bytes: Buffer;
  try {
    bytes = await sharp(input, { limitInputPixels: 50_000_000, failOn: "error" })
      .rotate()
      .resize({ width: STAFF_PHOTO_PX, height: STAFF_PHOTO_PX, fit: "cover", position: "attention" })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 82, mozjpeg: true })
      .toBuffer();
  } catch {
    throw new UploadRejected("This photo could not be read. Try another photo.");
  }
  await virusScan(bytes);
  return { bytes, contentType: "image/jpeg", extension: "jpg", fileName: "photo.jpg", sha256: createHash("sha256").update(bytes).digest("hex") };
}

/** Executives a person is linked to: their own executive profile, or the executives they are assigned to as PA. */
async function linkedExecutiveIds(userId: string): Promise<string[]> {
  const rows = await prisma.executive.findMany({ where: { OR: [{ userId }, { pas: { some: { userId } } }] }, select: { id: true } });
  return rows.map((r) => r.id);
}

/**
 * May `viewer` see this person's photo and phone? Yourself; the Global Admin and Admin (Lead PA);
 * otherwise only people who share an executive (an executive and their PAs, PAs of the same executive).
 */
export async function canSeeStaff(viewer: CurrentUser, targetId: string): Promise<boolean> {
  if (viewer.id === targetId || USER_MANAGERS.includes(viewer.role)) return true;
  const [mine, theirs] = await Promise.all([visibleExecutiveIds(viewer), linkedExecutiveIds(targetId)]);
  if (mine === null) return true;
  return theirs.some((id) => mine.includes(id));
}

export interface StaffContact {
  phone: string | null;
  /** Changes when the photo changes (cache key for the photo URL); null when there is no photo. */
  photoVersion: number | null;
  /** Staff category (Settings → System configuration); null: the role label is shown. */
  categoryId?: string | null;
}

/** Phone and photo for these people. The caller must already have checked who may see them. */
export async function staffContacts(userIds: string[]): Promise<Map<string, StaffContact>> {
  const ids = [...new Set(userIds)];
  if (ids.length === 0) return new Map();
  const [rows, members] = await Promise.all([
    prisma.staffProfile.findMany({ where: { userId: { in: ids } } }),
    prisma.driver.findMany({ where: { userId: { in: ids } }, select: { userId: true, phoneSealed: true, categoryId: true } }),
  ]);
  const out = new Map<string, StaffContact>(
    rows.map((r) => [r.userId, { phone: openField(r.phoneSealed, FIELD.userPhone), photoVersion: r.photoKey && r.photoUpdatedAt ? r.photoUpdatedAt.getTime() : null, categoryId: r.categoryId }]),
  );
  // A staff member's login: phone and category are on their staff row (Settings → Staff).
  for (const m of members) out.set(m.userId!, { photoVersion: out.get(m.userId!)?.photoVersion ?? null, phone: openField(m.phoneSealed, FIELD.driverPhone), categoryId: m.categoryId });
  return out;
}

export const NO_CONTACT: StaffContact = { phone: null, photoVersion: null };
