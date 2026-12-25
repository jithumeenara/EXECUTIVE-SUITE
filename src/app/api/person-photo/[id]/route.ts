import { connection } from "next/server";
import { getCurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { readStoredFile } from "@/server/files";

// The photo of somebody in the people's list, only after sign-in: every office login sees that list.
// Somebody with a login has the photo there. Served like the member's photo: own type, sandbox, no
// shared cache. The page adds ?v=<when it changed>.

const NO = (status: number, text: string) => new Response(text, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(_: Request, { params }: RouteContext<"/api/person-photo/[id]">) {
  await connection();
  if (!(await getCurrentUser())) return NO(401, "Sign in");
  const { id } = await params;
  if (!isUuid(id)) return NO(404, "Not found");
  const one = { photoKey: true, photoType: true } as const;
  const p = await prisma.person.findFirst({ where: { id, deletedAt: null }, select: { ...one, user: { select: one } } });
  const m = p?.user ?? p;
  if (!m?.photoKey || (m.photoType !== "image/jpeg" && m.photoType !== "image/png")) return NO(404, "Not found");
  const bytes = await readStoredFile(m.photoKey);
  if (!bytes) return NO(404, "Not found");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": m.photoType,
      "Content-Length": String(bytes.length),
      "Content-Disposition": "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
