import { connection } from "next/server";
import { getCurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { readStoredFile } from "@/server/files";

// The photo of the login that asks, never somebody else's: no id is taken. Served with its own type, in a sandbox, never cached by a shared
// cache. The page adds ?v=<when it changed> so a new photo is fetched at once.

const NO = (status: number, text: string) => new Response(text, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NO(401, "Sign in");
  const m = await prisma.user.findUnique({ where: { id: user.id }, select: { photoKey: true, photoType: true } });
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
