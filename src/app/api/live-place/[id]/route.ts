import { connection } from "next/server";
import { getCurrentUser } from "@/lib/authz";
import { isUuid } from "@/lib/ids";
import { placeUrl } from "@/lib/live-place";
import { placeOf } from "@/server/live-places";

// Opens Google Maps where somebody going along is now. After sign-in only, never cached; the place
// is looked up at the tap, so the page itself does not carry it and the newest one opens.
const answer = (text: string, status: number) => new Response(text, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(_: Request, ctx: RouteContext<"/api/live-place/[id]">) {
  await connection();
  if (!(await getCurrentUser())) return answer("Sign in", 401);
  const { id } = await ctx.params;
  const place = isUuid(id) ? await placeOf(id, new Date()) : null;
  // Stopped meanwhile: back to the day, where the row is gone too.
  return new Response(null, { status: 307, headers: { Location: place ? placeUrl(place) : "/", "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}
