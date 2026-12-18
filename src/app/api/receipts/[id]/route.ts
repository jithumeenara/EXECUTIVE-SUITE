import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { EVERYONE, MANAGERS, authorize, visibleExecutiveIds } from "@/lib/authz";
import { audit } from "@/lib/audit";
import { prisma } from "@/lib/db";
import { readStoredFile } from "@/server/attachments";

const NO_STORE = { "Cache-Control": "no-store, private" };

// Serves the bill of an expense to the office people who may see that executive (Global Admin, Admin, PA),
// and to the person who spent it. Unknown and hidden bills both answer 404, so ids cannot be probed.
export async function GET(request: Request, ctx: { params: Promise<{ id: string }> }) {
  await connection();
  let user;
  try {
    user = await authorize(EVERYONE);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE });
  }
  const { id } = await ctx.params;
  const notFound = () => NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
  if (!z.uuid().safeParse(id).success) return notFound();

  const e = await prisma.expense.findUnique({
    where: { id },
    select: { id: true, executiveId: true, description: true, spentByUserId: true, spentByDriverId: true, createdById: true, receiptKey: true, receiptName: true, receiptType: true },
  });
  if (!e || !e.receiptKey || !e.receiptType) return notFound();
  const mine = e.spentByUserId === user.id || (user.staff?.driverId != null && e.spentByDriverId === user.staff.driverId) || e.createdById === user.id;
  let allowed = mine;
  if (!allowed && MANAGERS.includes(user.role)) {
    const visible = await visibleExecutiveIds(user);
    allowed = visible === null || visible.includes(e.executiveId);
  }
  if (!allowed) return notFound();

  const bytes = await readStoredFile(e.receiptKey);
  if (!bytes) return NextResponse.json({ error: "The file is missing on the server." }, { status: 410, headers: NO_STORE });
  await audit(prisma, { actorId: user.id, action: "receipt.view", entityType: "expense", entityId: e.id, summary: `Opened the bill of “${e.description}”` });

  // PDFs always download (never run inside the app's origin); photos open inline unless ?download=1.
  const inline = e.receiptType.startsWith("image/") && new URL(request.url).searchParams.get("download") !== "1";
  const ext = e.receiptKey.split(".").pop();
  const encoded = encodeURIComponent(e.receiptName ?? `bill.${ext}`).replace(/['()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      ...NO_STORE,
      "Content-Type": e.receiptType,
      "Content-Length": String(bytes.length),
      "Content-Disposition": `${inline ? "inline" : "attachment"}; filename="bill.${ext}"; filename*=UTF-8''${encoded}`,
      "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
