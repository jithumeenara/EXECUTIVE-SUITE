"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { isAPIError } from "better-auth/api";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { audit } from "@/lib/audit";
import { errorState, formObject, type FormState } from "@/lib/forms";
import { hashInviteToken, isInviteTokenShape } from "@/lib/invite-token";
import { ROLES, ROLE_LABELS, type Role } from "@/lib/permissions";

// Public endpoint (no session): anyone can call it, so the token is the only key.
// The invitation is claimed atomically before the account is made, so a link works once.
const Schema = z
  .object({
    token: z.string().max(64),
    password: z.string().min(12, "Use at least 12 characters.").max(128, "Use at most 128 characters."),
    confirm: z.string().max(128),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords do not match." });

const INVALID = "This invitation link is not valid any more. Ask your administrator for a new one.";

export async function acceptInvitation(_: FormState, formData: FormData): Promise<FormState> {
  const parsed = Schema.safeParse(formObject(formData));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Please correct the highlighted fields.", fieldErrors };
  }
  const { token, password } = parsed.data;
  if (!isInviteTokenShape(token)) return { error: INVALID };
  const tokenHash = hashInviteToken(token);
  const now = new Date();

  // Never a Global Administrator by invitation (there is only one; old invitations are void).
  const claimed = await prisma.invitation.updateMany({ where: { tokenHash, acceptedAt: null, revokedAt: null, expiresAt: { gt: now }, role: { not: "superadmin" } }, data: { acceptedAt: now } });
  if (claimed.count !== 1) return { error: INVALID };
  const inv = await prisma.invitation.findUniqueOrThrow({ where: { tokenHash } });
  const release = () => prisma.invitation.update({ where: { id: inv.id }, data: { acceptedAt: null } });

  try {
    if (!(ROLES as readonly string[]).includes(inv.role)) throw new Error("Invitation has an unknown role");
    if (await prisma.user.findUnique({ where: { email: inv.email }, select: { id: true } })) {
      return { error: "An account with this email already exists. Sign in instead, or ask your administrator." };
    }
    // Server-side call without a session: allowed by Better Auth for trusted server code only.
    const res = await auth.api.createUser({ body: { name: inv.name, email: inv.email, password, role: inv.role as Role } });
    await prisma.user.update({ where: { id: res.user.id }, data: { emailVerified: true } });
    await audit(prisma, { actorId: res.user.id, action: "user.invite.accept", entityType: "user", entityId: res.user.id, summary: `${inv.name} accepted the invitation as ${ROLE_LABELS[inv.role as Role]}` });
  } catch (err) {
    await release();
    if (isAPIError(err) && /breach/i.test(err.message)) return { error: err.message, fieldErrors: { password: "Choose a different password." } };
    return errorState(err);
  }
  redirect("/login/welcome");
}
