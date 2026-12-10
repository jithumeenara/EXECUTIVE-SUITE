import { NextResponse, type NextRequest } from "next/server";
import { getSessionCookie } from "better-auth/cookies";

// Optimistic check only: no session cookie → go to the login page.
// It does NOT validate the session. Every page, Server Action and Route Handler
// checks the real session again with requireUser()/authorize() (src/lib/authz.ts).
const PUBLIC_PATHS = ["/login", "/invite", "/api/auth", "/api/health", "/api/telegram/webhook"];

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();

  if (!getSessionCookie(request)) {
    const url = new URL("/login", request.url);
    if (pathname !== "/") url.searchParams.set("next", pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  // Skip static files and Next.js internals.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|icon|apple-icon|manifest|robots.txt|sw.js|offline.html).*)"],
};
