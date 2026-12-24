import "server-only";
import { cache } from "react";
import { headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { AuthorizationError } from "@/lib/authz-error";
import { prisma } from "@/lib/db";
import { isRole, may, type Power, type Role } from "@/lib/roles";

// Every page, Server Action and Route Handler calls one of these. Server Actions are public POST
// endpoints, so the check happens inside each one, never only by hiding a button.

export interface CurrentUser {
  id: string;
  name: string;
  username: string;
  role: Role;
  locale: string;
}

/** The signed-in login for this request, or null. Read from the database on every request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Not from the cookie cache: a password reset or switch-off ends the session at once
  // (security review 24 Dec 2026, item 2).
  const session = await auth.api.getSession({ headers: await headers(), query: { disableCookieCache: true } });
  if (!session) return null;
  // The session cookie cache can lag up to a minute: role and switch-off are read fresh.
  const u = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, name: true, username: true, role: true, active: true, locale: true } });
  if (!u || !u.active || !isRole(u.role)) return null;
  return { id: u.id, name: u.name, username: u.username ?? "", role: u.role, locale: u.locale };
});

/** Pages: visitors go to the login page; a Global Admin page is "not found" for everybody else. */
export async function requireUser(power?: Power): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (power && !may(user.role, power)) notFound();
  return user;
}

/** Server Actions and Route Handlers: throws instead of redirecting. */
export async function authorize(power?: Power): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new AuthorizationError("sessionEnded");
  if (power && !may(user.role, power)) throw new AuthorizationError();
  return user;
}

export const isGlobalAdmin = (user: CurrentUser) => user.role === "superadmin";

/** The login as the actor of a history entry. */
export const actorOf = (user: CurrentUser) => ({ kind: "user" as const, id: user.id, name: user.name });

export { AuthorizationError };
