import { connection } from "next/server";
import { getCurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { mascotOf } from "@/server/mascot";

// A line of the mascot with a name or a title in it, only after sign-in. Phones ask for a sound in parts (Range).

const NO = (status: number, text: string) => new Response(text, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request, { params }: RouteContext<"/api/voice/[id]">) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NO(401, "Sign in");
  // Only for the logins that have the mascot.
  if (!(await mascotOf(user.id)).may) return NO(404, "Not found");
  const { id } = await params;
  const row = isUuid(id) ? await prisma.voiceLine.findUnique({ where: { id }, select: { audio: true } }) : null;
  if (!row?.audio) return NO(404, "Not found");
  const all = row.audio;
  const headers: Record<string, string> = {
    "Content-Type": "audio/mpeg",
    "Accept-Ranges": "bytes",
    "Content-Disposition": "inline",
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private, no-store",
    "Cross-Origin-Resource-Policy": "same-origin",
  };
  const m = /^bytes=(\d{0,9})-(\d{0,9})$/.exec(request.headers.get("range") ?? "");
  if (!m || (!m[1] && !m[2])) return new Response(all, { headers: { ...headers, "Content-Length": String(all.length) } });
  const from = m[1] ? Number(m[1]) : Math.max(0, all.length - Number(m[2]));
  const to = m[1] && m[2] ? Math.min(Number(m[2]), all.length - 1) : all.length - 1;
  if (from > to) return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${all.length}` } });
  return new Response(all.slice(from, to + 1), { status: 206, headers: { ...headers, "Content-Length": String(to - from + 1), "Content-Range": `bytes ${from}-${to}/${all.length}` } });
}
