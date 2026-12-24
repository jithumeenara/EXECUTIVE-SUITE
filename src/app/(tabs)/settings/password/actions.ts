"use server";

import { headers } from "next/headers";
import { isAPIError } from "better-auth/api";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { auth } from "@/lib/auth";
import { actorOf, authorize } from "@/lib/authz";
import { prisma } from "@/lib/db";
import { audit } from "@/server/audit";
import { checkPassword } from "@/server/accounts";
import { guarded } from "@/server/guarded";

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
    try {
      await auth.api.changePassword({ body: { currentPassword: current, newPassword: next as string, revokeOtherSessions: true }, headers: await headers() });
    } catch (err) {
      if (!isAPIError(err)) throw err;
      const code = String((err.body as { code?: string } | undefined)?.code ?? "");
      if (code === "INVALID_PASSWORD") return refuse("wrongPassword", ["current"]);
      if (code === "PASSWORD_COMPROMISED") return refuse("breached", ["password"]);
      if (code.includes("FRESH") || err.statusCode === 401) return refuse("freshNeeded");
      if (code === "PASSWORD_TOO_SHORT") return refuse("shortPassword", ["password"]);
      throw err;
    }
    await prisma.$transaction((tx) => audit(tx, actorOf(user), "app", { action: "password.self", entityType: "user", entityId: user.id, summary: `${user.name}: changed own password; other devices signed out` }));
    return done("passwordChanged");
  });
}
