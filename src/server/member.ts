import "server-only";
import { cache } from "react";
import { prisma } from "@/lib/db";
import { isHonorific, isPost, type Honorific, type Post } from "@/lib/term";

// The member of this installation (one row). Every login may read and change it.

export interface MemberView {
  name: string;
  post: Post;
  /** How messages address them: sir, madam or the office's own word. */
  honorific: Honorific;
  designation: string | null;
  seat: string;
  from: string;
  to: string;
  /** The version the form showed (updatedAt); a save with another version is refused. */
  version: string;
  /** When the photo was last changed (to bust the browser's copy), or null without a photo. */
  photo: string | null;
}

const dayKey = (d: Date) => d.toISOString().slice(0, 10);

export async function getMember(): Promise<MemberView | null> {
  const m = await prisma.member.findUnique({ where: { id: 1 } });
  if (!m || !isPost(m.post)) return null;
  return { name: m.name, post: m.post, honorific: isHonorific(m.honorific) ? m.honorific : "sir", designation: m.designation, seat: m.seat, from: dayKey(m.termFrom), to: dayKey(m.termTo), version: m.updatedAt.toISOString(), photo: m.photoKey && m.photoAt ? String(m.photoAt.getTime()) : null };
}

/** The member's own login: it shows the member's photo and profile, and has none of its own (DECISIONS 72). */
export const isMemberLogin = cache(async (userId: string) => (await prisma.user.findUnique({ where: { id: userId }, select: { alertLabel: true } }))?.alertLabel === "executive");

/** Where the member's photo is served; null without one. */
export const memberPhotoUrl = (m: { photo: string | null } | null) => (m?.photo ? `/api/member-photo?v=${m.photo}` : null);
