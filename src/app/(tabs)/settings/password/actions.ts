"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { isAPIError } from "better-auth/api";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { auth } from "@/lib/auth";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";
import { checkPassword, endAlertWays } from "@/server/accounts";
import { guarded } from "@/server/guarded";
import { clientAddress, lockedUntil, oneTryAtATime, recordFailedSignIn } from "@/server/sign-in-guard";

/** Change one's own password; other devices are signed out. Any login. */
export async function changeOwnPassword(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize();
    const current = form.get("current");
    const next = form.get("password");
    if (typeof current !== "string" || !current) return refuse("wrongPassword", ["current"]);
    const bad = checkPassword(next);
    if (bad) return bad;
    if (next !== form.get("again")) return refuse("notSame", ["again"]);
    // The given password typed again is not a new one: whoever gave it still knows it.
    if (next === current) return refuse("samePassword", ["password"]);
    // Wrong current passwords count like wrong sign-ins (security review 24 Dec 2026, item 5):
    // somebody holding an unlocked phone cannot guess it without limit.
    const address = clientAddress(await headers());
    const from = await headers();
    const wrong = await oneTryAtATime(user.username, async (): Promise<ActionResult | null> => {
      if (await lockedUntil(user.username, address)) return refuse("locked");
      try {
        await auth.api.changePassword({ body: { currentPassword: current, newPassword: next as string, revokeOtherSessions: true }, headers: from });
        return null;
      } catch (err) {
      if (!isAPIError(err)) throw err;
      const code = String((err.body as { code?: string } | undefined)?.code ?? "");
      if (code === "INVALID_PASSWORD") {
        await recordFailedSignIn(user.username, address);
        return refuse("wrongPassword", ["current"]);
      }
      if (code === "PASSWORD_COMPROMISED") return refuse("breached", ["password"]);
      if (code.includes("FRESH") || err.statusCode === 401) return refuse("freshNeeded");
      if (code === "PASSWORD_TOO_SHORT") return refuse("shortPassword", ["password"]);
      throw err;
      }
    });
    if (wrong) return wrong;
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { passwordGiven: false } });
      await endAlertWays(tx, user.id, actorOf(user), "new password");
      await audit(tx, actorOf(user), "app", { action: "password.self", entityType: "user", entityId: user.id, summary: `${user.name}: changed own password; other devices signed out` });
    });
    revalidatePath("/", "layout");
    return done("passwordChanged");
  });
}
