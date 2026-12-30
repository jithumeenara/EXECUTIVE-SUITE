import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { AuthorizationError } from "@/lib/authz-error";
import { actorOf, type CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { isOver } from "@/lib/people";
import { isRole, may, type Power } from "@/lib/roles";

// Every page, Server Action and Route Handler calls one of these. Server Actions are public POST
// endpoints, so the check happens inside each one, never only by hiding a button.

/**
 * The request's headers with the cookies as they are now. A Server Action may have replaced the
 * session (new password, two-step sign-in): the page drawn after it must see the new one, else the
 * person is sent to the sign-in page.
 */
export async function sessionHeaders(): Promise<Headers> {
  const [now, jar] = await Promise.all([headers(), cookies()]);
  const h = new Headers(now);
  h.set("cookie", jar.getAll().map((c) => `${c.name}=${encodeURIComponent(c.value)}`).join("; "));
  return h;
}

/** The signed-in login for this request, or null. Read from the database on every request. */
export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Not from the cookie cache: a password reset or switch-off ends the session at once
  // (security review 24 Dec 2026, item 2).
  const session = await auth.api.getSession({ headers: await sessionHeaders(), query: { disableCookieCache: true } });
  if (!session) return null;
  // The session cookie cache can lag up to a minute: role and switch-off are read fresh.
  const u = await prisma.user.findUnique({ where: { id: session.user.id }, select: { id: true, name: true, username: true, role: true, active: true, locale: true, untilDay: true, addsPeople: true, addsLogins: true, addsMember: true } });
  // A temporary login ends with its last day, even when the worker is not running.
  if (!u || !u.active || isOver(u.untilDay) || !isRole(u.role)) return null;
  return { id: u.id, name: u.name, username: u.username ?? "", role: u.role, locale: u.locale, addsPeople: u.addsPeople, addsLogins: u.addsLogins, addsMember: u.addsMember };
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

export { actorOf, AuthorizationError, type CurrentUser };
