import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { EVERYONE, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { readStoredFile } from "@/server/attachments";
import { canSeeStaff } from "@/server/staff";

const NO_STORE = { "Cache-Control": "no-store, private" };
const UserId = z.string().regex(/^[A-Za-z0-9_-]{1,100}$/);

// A staff member's profile photo, for signed-in people allowed to see that person (src/server/staff.ts).
// Missing and hidden photos both answer 404. The URL carries ?v=<version>, so the browser may keep it briefly.
export async function GET(_request: Request, ctx: RouteContext<"/api/users/[id]/photo">) {
  await connection();
  let viewer;
  try {
    viewer = await authorize(EVERYONE);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const { id } = await ctx.params;
  if (!UserId.safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  const profile = await prisma.staffProfile.findUnique({ where: { userId: id }, select: { photoKey: true } });
  if (!profile?.photoKey || !(await canSeeStaff(viewer, id))) return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  const bytes = await readStoredFile(profile.photoKey);
  if (!bytes) return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Cache-Control": "private, no-cache", // revalidated each time, so removed access takes effect at once
      "Content-Type": "image/jpeg",
      "Content-Length": String(bytes.length),
      "Content-Disposition": 'inline; filename="photo.jpg"',
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
