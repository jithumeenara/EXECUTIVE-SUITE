import { NextResponse, connection } from "next/server";
import { MANAGERS, assertExecutiveVisible, authorize } from "@/lib/authz";
import { uuid } from "@/lib/forms";
import { liveNow } from "@/server/live-location";

// Who shares a live location on this executive's day (LivePosition asks while the page is open).
// The office only, and only for executives they may see.

const NO_STORE = { "Cache-Control": "no-store, private" };

export async function GET(request: Request) {
  await connection();
  try {
    const user = await authorize(MANAGERS);
    const exec = uuid.safeParse(new URL(request.url).searchParams.get("exec"));
    if (!exec.success) return NextResponse.json({ error: "Not found" }, { status: 404, headers: NO_STORE });
    await assertExecutiveVisible(user, exec.data);
    return NextResponse.json({ people: await liveNow(exec.data, user) }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Not allowed" }, { status: 403, headers: NO_STORE });
  }
}
