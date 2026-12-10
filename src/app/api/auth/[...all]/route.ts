import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { isAdminPluginPath } from "@/lib/auth-paths";

// Better Auth endpoints: sign-in, sign-out, session, two-factor, password change.
// Rate limits and password rules are configured in src/lib/auth.ts.
// The admin plugin's endpoints are closed here (see src/lib/auth-paths.ts).
const handler = toNextJsHandler(auth);
const blocked = (req: Request) => isAdminPluginPath(new URL(req.url).pathname);
const notFound = () => new Response("Not Found", { status: 404 });

export async function GET(req: Request) {
  return blocked(req) ? notFound() : handler.GET(req);
}

export async function POST(req: Request) {
  return blocked(req) ? notFound() : handler.POST(req);
}
