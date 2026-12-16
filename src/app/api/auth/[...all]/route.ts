import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { isAccountChangePath, isAdminPluginPath, isSelfEditPath, isTwoFactorDisablePath } from "@/lib/auth-paths";
import { ROLES, type Role } from "@/lib/permissions";
import { isTwoFactorRequired } from "@/lib/two-factor-policy";
import { getTwoFactorPolicy } from "@/server/system-settings";

// Better Auth endpoints: sign-in, sign-out, session, two-factor, password change.
// Rate limits and password rules are configured in src/lib/auth.ts.
// Closed here: the admin plugin's endpoints (see src/lib/auth-paths.ts), and turning
// two-step verification off when the Global Administrator requires it for the user's role.
const handler = toNextJsHandler(auth);
const pathOf = (req: Request) => new URL(req.url).pathname;
const refuse = (status: number, message: string) => Response.json({ message }, { status });

async function twoFactorRequiredFor(req: Request) {
  const session = await auth.api.getSession({ headers: req.headers });
  const role = (session?.user as { role?: string } | undefined)?.role;
  if (!role || !(ROLES as readonly string[]).includes(role)) return false;
  return isTwoFactorRequired(await getTwoFactorPolicy(), role as Role);
}

export async function GET(req: Request) {
  return isAdminPluginPath(pathOf(req)) ? refuse(404, "Not Found") : handler.GET(req);
}

export async function POST(req: Request) {
  const path = pathOf(req);
  if (isAdminPluginPath(path) || isSelfEditPath(path)) return refuse(404, "Not Found");
  if (isAccountChangePath(path)) {
    const fresh = await auth.api.getSession({ headers: req.headers, query: { disableCookieCache: true } }).catch(() => null);
    if (!fresh) return refuse(401, "Sign in again.");
  }
  if (isTwoFactorDisablePath(path) && (await twoFactorRequiredFor(req))) {
    return refuse(403, "Two-step verification is required for your role and cannot be turned off.");
  }
  return handler.POST(req);
}
