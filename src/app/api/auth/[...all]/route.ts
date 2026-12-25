import { toNextJsHandler } from "better-auth/next-js";
import { auth } from "@/lib/auth";
import { isOpenAuthPath } from "@/lib/auth-paths";

// Better Auth over HTTP: sign-in with a user name, its second step, sign-out and the session only (src/lib/auth-paths.ts).
const handler = toNextJsHandler(auth);
const notFound = () => Response.json({ message: "Not Found" }, { status: 404 });

export async function GET(req: Request) {
  return isOpenAuthPath("GET", new URL(req.url).pathname) ? handler.GET(req) : notFound();
}

export async function POST(req: Request) {
  return isOpenAuthPath("POST", new URL(req.url).pathname) ? handler.POST(req) : notFound();
}
