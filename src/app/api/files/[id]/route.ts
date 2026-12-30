import { connection } from "next/server";
import { getCurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { readStoredFile } from "@/server/files";
import { maySee, programmeOfLeg } from "@/server/private";

// A programme's invitation letter or photo, only after sign-in. Served with its own type, never
// guessed by the browser, in a sandbox, and never cached. A PDF is always a download (the page draws
// it with pdf.js from these bytes); a picture is shown, or downloaded with ?download=1.

const NOT_FOUND = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

async function vehiclePaper(id: string) {
  const p = await prisma.vehiclePaper.findUnique({ where: { id }, select: { fileName: true, contentType: true, storageKey: true } });
  return p?.storageKey ? { fileName: p.fileName ?? "file", contentType: p.contentType ?? "application/octet-stream", storageKey: p.storageKey } : null;
}

/** The photo or PDF of a ticket: for every login, like the rest of the journey. */
async function ticketFile(id: string) {
  const l = await prisma.tripLeg.findUnique({ where: { id }, select: { fileName: true, fileType: true, fileKey: true } });
  return l?.fileKey ? { fileName: l.fileName ?? "ticket", contentType: l.fileType ?? "application/octet-stream", storageKey: l.fileKey } : null;
}

export async function GET(req: Request, ctx: RouteContext<"/api/files/[id]">) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return new Response("Sign in", { status: 401, headers: { "Cache-Control": "no-store" } });
  const { id } = await ctx.params;
  if (!isUuid(id)) return NOT_FOUND();
  // A programme's file, a document of a work that has not been taken off, a paper of a vehicle, or a ticket.
  const select = { fileName: true, contentType: true, storageKey: true } as const;
  const own = await prisma.programmeFile.findUnique({ where: { id }, select: { ...select, programme: { select: { id: true, kind: true } } } });
  // Of a private programme only for those who see it; to the others it is not there.
  if (!(await maySee(user, own?.programme ?? (await programmeOfLeg(id))))) return NOT_FOUND();
  const f =
    own ??
    (await prisma.workFile.findFirst({ where: { id, work: { removedAt: null } }, select })) ??
    (await vehiclePaper(id)) ??
    (await ticketFile(id));
  if (!f) return NOT_FOUND();
  const bytes = await readStoredFile(f.storageKey);
  if (!bytes) return NOT_FOUND();
  const download = f.contentType === "application/pdf" || new URL(req.url).searchParams.get("download") === "1";
  const name = encodeURIComponent(f.fileName);
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": f.contentType,
      "Content-Length": String(bytes.length),
      "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${name}`,
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
