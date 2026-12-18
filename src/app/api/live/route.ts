import { NextResponse, connection } from "next/server";
import { EVERYONE, authorize } from "@/lib/authz";
import { liveMarker } from "@/server/live-marker";

// Change marker for open pages (see LiveRefresh). Signed-in users only. Returns an opaque value
// that changes when anything is saved, or a notification arrives for this user, and nothing else.
export async function GET() {
  await connection(); // request time only, never prerendered at build
  let user;
  try {
    user = await authorize(EVERYONE);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: { "Cache-Control": "no-store" } });
  }
  const v = await liveMarker(user.id);
  return NextResponse.json({ v }, { headers: { "Cache-Control": "no-store, private" } });
}
