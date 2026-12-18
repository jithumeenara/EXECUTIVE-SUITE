import "server-only";
import { getCurrentUser } from "@/lib/authz";
import { liveMarker } from "@/server/live-marker";
import { LiveRefreshClient } from "./live-refresh-client";

/**
 * Keeps a page current while it is open. The page carries the marker it was made with, so a change in
 * the moments before the first check is noticed too.
 */
export async function LiveRefresh() {
  const user = await getCurrentUser();
  return user ? <LiveRefreshClient marker={await liveMarker(user.id)} /> : null;
}
