import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { authorize, visibleExecutiveIds } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { seesJourney } from "@/server/programme-privacy";
import { audit } from "@/lib/audit";
import { readStoredFile } from "@/server/attachments";

const NO_STORE = { "Cache-Control": "no-store, private" };

// Serves a leg's ticket to signed-in office accounts and executives who may see the executive. Staff
// logins are refused by authorize() (tickets carry booking numbers). Unknown and hidden tickets both
// answer 404, so ids cannot be probed. Every open is audited.
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  let user;
  try {
    user = await authorize();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const { id } = await ctx.params;
  if (!z.uuid().safeParse(id).success) return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });

  const ticket = await prisma.segmentTicket.findUnique({ where: { id }, include: { segment: { select: { toPlace: true, journey: { select: { id: true, executiveId: true } } } } } });
  const visible = ticket ? await visibleExecutiveIds(user) : null;
  if (!ticket || (visible !== null && !visible.includes(ticket.segment.journey.executiveId)) || !(await seesJourney(user, ticket.segment.journey.id))) {
    return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  }
  const bytes = await readStoredFile(ticket.storageKey);
  if (!bytes) return NextResponse.json({ error: "The file is missing on the server." }, { status: 410, headers: NO_STORE });

  await audit(prisma, { actorId: user.id, action: "ticket.view", entityType: "journey", entityId: ticket.segment.journey.id, summary: `Opened ticket “${ticket.fileName}” (leg to ${ticket.segment.toPlace})`, data: { ticketId: ticket.id } });

  // PDFs always download (never run inside the app's origin); photos open inline unless ?download=1.
  const inline = ticket.contentType.startsWith("image/") && new URL(request.url).searchParams.get("download") !== "1";
  const encoded = encodeURIComponent(ticket.fileName).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      ...NO_STORE,
      "Content-Type": ticket.contentType,
      "Content-Length": String(bytes.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="ticket.${ticket.fileName.split(".").pop()}"; filename*=UTF-8''${encoded}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
