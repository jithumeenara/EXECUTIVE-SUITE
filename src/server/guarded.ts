import "server-only";
import { unstable_rethrow } from "next/navigation";
import { refuse, type ActionResult } from "@/lib/action-result";
import { AuthorizationError } from "@/lib/authz-error";

/**
 * Runs a Server Action's work: a refusal of authorize() becomes its words, any other error a short
 * "could not save" (logged without details for the browser). Redirects pass through.
 */
export async function guarded(work: () => Promise<ActionResult>): Promise<ActionResult> {
  try {
    return await work();
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AuthorizationError) return refuse(err.say);
    console.error("Action failed:", err instanceof Error ? err.message : err);
    return refuse("failed");
  }
}
