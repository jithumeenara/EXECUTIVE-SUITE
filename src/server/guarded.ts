import "server-only";
import { unstable_rethrow } from "next/navigation";
import { refuse, type ActionResult } from "@/lib/action-result";
import { AuthorizationError } from "@/lib/authz-error";
import { settleCars } from "@/server/day-cars";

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

/**
 * The same for what may change who drives (programmes, tickets, people, vehicles, choices): the cars of the
 * coming trips are worked out again before the page is. When that fails the change itself is saved all the
 * same, and the worker does it in a minute.
 */
export async function guardedCars(work: () => Promise<ActionResult>): Promise<ActionResult> {
  return guarded(async () => {
    const settle = () => settleCars().catch((err) => console.error("Cars not settled:", err instanceof Error ? err.message : err));
    try {
      const result = await work();
      if (result.ok) await settle();
      return result;
    } catch (err) {
      // A redirect after a save. Not after a refusal: nobody without a login sets this going.
      if (typeof err === "object" && err !== null && "digest" in err && String(err.digest).startsWith("NEXT_REDIRECT")) await settle();
      throw err;
    }
  });
}
