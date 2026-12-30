import { connection } from "next/server";
import { getCurrentUser } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { isUuid } from "@/lib/ids";
import { readStoredFile } from "@/server/files";
import { maySee, programmeOfLeg } from "@/server/private";

// The photo of a vehicle, only after sign-in: one of the office's (its id), the one at the other end of a flight or
// train (the ticket's id), or one sent in through a link and not answered yet (the link's id). Served like the other
// photos: own type, sandbox, no shared cache.

const NO = (status: number, text: string) => new Response(text, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(_: Request, { params }: RouteContext<"/api/vehicle-photo/[id]">) {
  await connection();
  const user = await getCurrentUser();
  if (!user) return NO(401, "Sign in");
  const { id } = await params;
  if (!isUuid(id)) return NO(404, "Not found");
  const car = await prisma.vehicle.findUnique({ where: { id }, select: { photoKey: true, photoType: true } });
  const leg = car ? null : await prisma.tripLeg.findUnique({ where: { id }, select: { ridePhotoKey: true, ridePhotoType: true } });
  const sent = car || leg ? null : await prisma.rideLink.findUnique({ where: { id }, select: { photoKey: true, photoType: true, legId: true } });
  // The car of a private programme's journey is only for those who see it.
  if (!car && !(await maySee(user, await programmeOfLeg(sent?.legId ?? id)))) return NO(404, "Not found");
  const key = car?.photoKey ?? leg?.ridePhotoKey ?? sent?.photoKey;
  const type = car?.photoType ?? leg?.ridePhotoType ?? sent?.photoType;
  if (!key || (type !== "image/jpeg" && type !== "image/png")) return NO(404, "Not found");
  const bytes = await readStoredFile(key);
  if (!bytes) return NO(404, "Not found");
  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": type,
      "Content-Length": String(bytes.length),
      "Content-Disposition": "inline",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, no-store",
      "Cross-Origin-Resource-Policy": "same-origin",
    },
  });
}
