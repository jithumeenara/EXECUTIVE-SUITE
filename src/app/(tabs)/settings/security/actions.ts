"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { isAPIError } from "better-auth/api";
import QRCode from "qrcode";
import { z } from "zod";
import { done, refuse, type ActionResult, type ActionState } from "@/lib/action-result";
import { auth } from "@/lib/auth";
import { actorOf, authorize, sessionHeaders } from "@/lib/authz";
import type { CurrentUser } from "@/lib/current-user";
import { prisma } from "@/lib/db";
import { browserLabel } from "@/lib/web-push";
import { setLoginName } from "@/server/accounts";
import { audit } from "@/server/audit";
import { guarded } from "@/server/guarded";
import { clientAddress, lockedUntil, oneTryAtATime, recordFailedSignIn } from "@/server/sign-in-guard";

// One's own signed-in devices (every login) and two-step sign-in (every login since
// 30 Dec 2026). The id of the
// person always comes from the session, never from the form.

const PATH = "/settings/security";

async function currentSessionId(): Promise<string | null> {
  return (await auth.api.getSession({ headers: await sessionHeaders() }))?.session.id ?? null;
}

/** Sign one other device out. */
export async function endDevice(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const id = z.string().min(1).max(64).safeParse(form.get("id"));
    if (!id.success || id.data === (await currentSessionId())) return refuse("invalid");
    await prisma.$transaction(async (tx) => {
      // Only one's own; already gone (a second tap) is fine.
      const s = await tx.session.findFirst({ where: { id: id.data, userId: user.id }, select: { userAgent: true } });
      const { count } = await tx.session.deleteMany({ where: { id: id.data, userId: user.id } });
      if (count) await audit(tx, actorOf(user), "app", { action: "session.end", entityType: "user", entityId: user.id, summary: `${user.name}: signed out one device (${browserLabel(s?.userAgent ?? "")})` });
    });
    return done("deviceOut");
  });
  revalidatePath("/", "layout");
  return r;
}

/** Sign out everywhere but here. */
export async function endOtherDevices(): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const here = await currentSessionId();
    if (!here) return refuse("sessionEnded");
    await prisma.$transaction((tx) => endOthers(tx, user, here));
    return done("devicesOut");
  });
  revalidatePath("/", "layout");
  return r;
}

type Tx = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
async function endOthers(tx: Tx, user: CurrentUser, here: string) {
  const { count } = await tx.session.deleteMany({ where: { userId: user.id, id: { not: here } } });
  if (count) await audit(tx, actorOf(user), "app", { action: "session.end_others", entityType: "user", entityId: user.id, summary: `${user.name}: signed out ${count} other device${count === 1 ? "" : "s"}` });
}

/**
 * A step that needs the password again. Wrong ones count like wrong sign-ins (sign-in-guard.ts),
 * one try at a time.
 */
async function withPassword(user: CurrentUser, form: FormData, step: (password: string, from: Headers) => Promise<void>): Promise<ActionResult | null> {
  const password = form.get("password");
  if (typeof password !== "string" || !password || password.length > 128) return refuse("wrongPassword", ["password"]);
  const from = await headers();
  const address = clientAddress(from);
  return oneTryAtATime(user.username, async () => {
    if (await lockedUntil(user.username, address)) return refuse("locked");
    try {
      await step(password, from);
      return null;
    } catch (err) {
      if (!isAPIError(err)) throw err;
      const code = String((err.body as { code?: string } | undefined)?.code ?? "");
      if (code === "INVALID_PASSWORD") {
        await recordFailedSignIn(user.username, address);
        return refuse("wrongPassword", ["password"]);
      }
      if (code === "INVALID_CODE" || code === "INVALID_BACKUP_CODE") {
        await recordFailedSignIn(user.username, address);
        return refuse("wrongCode", ["code"]);
      }
      if (code === "TOTP_ALREADY_ENABLED") return refuse("stale");
      if (code.includes("FRESH") || err.statusCode === 401 || err.statusCode === 403) return refuse("signInFirst");
      throw err;
    }
  });
}

export type TwoStepSetup = { result: ActionResult; qr?: string; uri?: string; secret?: string; codes?: string[] } | null;

/** Password, then the picture for the code app and the spare codes. Not on until a code is typed. */
export async function startTwoStep(_: TwoStepSetup, form: FormData): Promise<TwoStepSetup> {
  let made: { qr: string; uri: string; secret: string; codes: string[] } | undefined;
  const result = await guarded(async () => {
    const user = await authorize();
    const bad = await withPassword(user, form, async (password, from) => {
      const r = await auth.api.enableTwoFactor({ body: { password, method: "totp" }, headers: from });
      if (r.method !== "totp") throw new Error("Two-step set-up gave no code address");
      // The library names the login by its hidden email: show the user name in the code app.
      const uri = new URL(r.totpURI);
      const secret = uri.searchParams.get("secret") ?? "";
      const shown = `otpauth://totp/${encodeURIComponent(`Executive Suite:${user.username}`)}?${uri.searchParams.toString()}`;
      made = { qr: await QRCode.toDataURL(shown, { margin: 1, width: 220 }), uri: shown, secret, codes: r.backupCodes };
    });
    return bad ?? done();
  });
  return { result, ...made };
}

/** The first code from the app turns it on; other devices are signed out. */
export async function confirmTwoStep(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const code = String(form.get("code") ?? "").replace(/\s/g, "");
    if (!/^\d{6}$/.test(code)) return refuse("wrongCode", ["code"]);
    const from = await headers();
    const address = clientAddress(from);
    const bad = await oneTryAtATime(user.username, async () => {
      if (await lockedUntil(user.username, address)) return refuse("locked");
      try {
        await auth.api.verifyTOTP({ body: { code }, headers: from });
        return null;
      } catch (err) {
        if (!isAPIError(err)) throw err;
        await recordFailedSignIn(user.username, address);
        return refuse("wrongCode", ["code"]);
      }
    });
    if (bad) return bad;
    // The library gave this device a new session: that one stays, the others end.
    const here = await currentSessionId();
    await prisma.$transaction(async (tx) => {
      // No session to be found (should not happen): then every one ends.
      await endOthers(tx, user, here ?? "");
      await audit(tx, actorOf(user), "app", { action: "two_step.on", entityType: "user", entityId: user.id, summary: `${user.name}: two-step sign-in on` });
    });
    return done("twoStepOn");
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

/**
 * Off: the password and a code (from the app, or a spare one), so that an unlocked phone and the
 * password are not enough. Off, the history and the end of the other sessions are one step.
 */
export async function stopTwoStep(_: ActionState, form: FormData): Promise<ActionResult> {
  const r = await guarded(async () => {
    const user = await authorize();
    const code = String(form.get("code") ?? "").replace(/\s/g, "");
    if (!code || code.length > 20) return refuse("wrongCode", ["code"]);
    const here = await currentSessionId();
    if (!here) return refuse("sessionEnded");
    const bad = await withPassword(user, form, async (password, from) => {
      await auth.api.verifyPassword({ body: { password }, headers: from });
      if (/^\d{6}$/.test(code)) await auth.api.verifyTOTP({ body: { code }, headers: from });
      else await auth.api.verifyBackupCode({ body: { code, disableSession: true }, headers: from });
    });
    if (bad) return bad;
    await prisma.$transaction(async (tx) => {
      const { count } = await tx.twoFactor.deleteMany({ where: { userId: user.id } });
      await tx.user.update({ where: { id: user.id }, data: { twoFactorEnabled: false } });
      if (count) await audit(tx, actorOf(user), "app", { action: "two_step.off", entityType: "user", entityId: user.id, summary: `${user.name}: two-step sign-in off` });
      await endOthers(tx, user, here);
    });
    return done("twoStepOff");
  });
  if (r.ok) revalidatePath("/", "layout");
  return r;
}

/** The Global Admin's own mail ID, with their password. The others' are changed on their pages. */
export async function changeOwnMail(_: ActionState, form: FormData): Promise<ActionResult> {
  return guarded(async () => {
    const user = await authorize("accounts");
    const bad = await withPassword(user, form, async (password, from) => {
      await auth.api.verifyPassword({ body: { password }, headers: from });
    });
    if (bad) return bad;
    const r = await setLoginName(user, user.id, form.get("username"), form.get("was"));
    if (r.ok) revalidatePath("/settings", "layout");
    return r;
  });
}
