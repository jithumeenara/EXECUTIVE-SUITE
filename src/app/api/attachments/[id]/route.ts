import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { authorize, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { seesProgramme } from "@/server/programme-privacy";
import { audit } from "@/lib/audit";
import { readStoredFile } from "@/server/attachments";

const NO_STORE = { "Cache-Control": "no-store, private" };

// Serves a programme attachment to signed-in users who may see the programme's executive.
// Unknown and hidden attachments both answer 404, so ids cannot be probed. Every open is audited.
export async function GET(request: Request, ctx: RouteContext<"/api/attachments/[id]">) {
  await connection();
  let user;
  try {
    user = await authorize();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });

  const a = await prisma.programmeAttachment.findUnique({ where: { id }, include: { programme: { select: { id: true, executiveId: true, title: true } } } });
  const visible = a ? await visibleExecutiveIds(user) : null;
  if (!a || (visible !== null && !visible.includes(a.programme.executiveId)) || !(await seesProgramme(user, a.programme.id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  }
  const bytes = await readStoredFile(a.storageKey);
  if (!bytes) return NextResponse.json({ error: "The file is missing on the server." }, { status: 410, headers: NO_STORE });

  await audit(prisma, { actorId: user.id, action: "attachment.view", entityType: "programme", entityId: a.programme.id, summary: `Opened “${a.fileName}” of “${a.programme.title}”`, data: { attachmentId: a.id } });

  // PDFs always download (never run inside the app's origin); photos open inline unless ?download=1.
  const inline = a.contentType.startsWith("image/") && new URL(request.url).searchParams.get("download") !== "1";
  const encoded = encodeURIComponent(a.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      ...NO_STORE,
      "Content-Type": a.contentType,
      "Content-Length": String(bytes.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="attachment.${a.fileName.split(".").pop()}"; filename*=UTF-8''${encoded}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
