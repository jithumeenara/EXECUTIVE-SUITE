import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";

// Before a Global Admin page is rendered: visitors go to the sign-in page, every other login gets
// a real 404 (a page that streams can only show "not found" with status 200). This is only the
// first gate: every page and Server Action still checks the role itself (requireUser/authorize).
export async function proxy(request: NextRequest) {
  const session = await auth.api.getSession({ headers: request.headers }).catch(() => null);
  if (!session) return NextResponse.redirect(new URL("/login", request.url));
  const u = await prisma.user.findUnique({ where: { id: session.user.id }, select: { role: true, active: true } });
  if (u?.active && u.role === "superadmin") return NextResponse.next();
  // A page view shows the app's "not found" page; anything else (a forged Server Action post) a bare 404.
  if (request.method !== "GET" && request.method !== "HEAD") {
    // Read the body first (Next.js caps it for the proxy), so the connection closes cleanly.
    await request.arrayBuffer().catch(() => undefined);
    return new NextResponse("Not Found", { status: 404 });
  }
  return NextResponse.rewrite(new URL("/not-found-for-you", request.url));
}

// The Global Admin pages (keep in step with the pages that call signedIn(..., power)). Written out:
// Next.js reads this list when it builds.
export const config = { matcher: ["/settings/alerts", "/settings/logins", "/settings/logins/:path*", "/settings/history", "/settings/system", "/settings/privacy", "/settings/mascot"] };
