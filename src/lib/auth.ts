import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, getIP, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { admin, haveIBeenPwned, twoFactor } from "better-auth/plugins";
import { prisma } from "@/lib/db";
import { ac, adminRole, executiveRole, paRole, staffRole, superadminRole } from "@/lib/permissions";
import { loginOver } from "@/lib/staff-access";
import { formatTime } from "@/lib/time";
import { clearFailedSignIns, clearLockout, lockedUntil, recordFailedSignIn, recordSignIn } from "@/server/security-events";
import { sendMail } from "@/server/mailer";
import { dropTelegramLink } from "@/server/telegram/links";

const isProd = process.env.NODE_ENV === "production";

/** Paths that finish a sign-in (password only, or password + two-step code). */
const SIGN_IN_PATHS = new Set(["/sign-in/email", "/two-factor/verify-totp", "/two-factor/verify-backup-code"]);
/** Paths that end the person's other access; a linked Telegram chat goes with it. */
const REVOKE_PATHS = new Set(["/change-password", "/revoke-other-sessions", "/revoke-sessions"]);

export const auth = betterAuth({
  appName: "Executive Suite",
  database: prismaAdapter(prisma, { provider: "postgresql" }),

  emailAndPassword: {
    enabled: true,
    // No public sign-up: an administrator creates the account or sends an invitation.
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    resetPasswordTokenExpiresIn: 60 * 30, // reset links work for 30 minutes, once
    // Not awaited: the reply must take the same time whether or not the email exists.
    sendResetPassword: async ({ user, url }) => {
      // Deleted and blocked accounts get no reset link (deleted ones have a ".invalid" address anyway).
      if ((user as { banned?: boolean | null }).banned) return;
      void sendMail({
        to: user.email,
        subject: "Reset your Executive Suite password",
        text: `Hello ${user.name},\n\nSomeone asked to reset the password of your Executive Suite account. To choose a new password, open this link within 30 minutes:\n\n${url}\n\nIf you did not ask for this, ignore this email: your password stays the same.\n`,
      }).catch((err) => console.error("Password reset email failed:", err instanceof Error ? err.message : err));
    },
    // A new password ends any lockout, and the change is recorded.
    onPasswordReset: async ({ user }) => {
      await clearLockout(user.id);
      await dropTelegramLink(user.id, "password reset by email link").catch((err) => console.error("Could not remove the Telegram link:", err instanceof Error ? err.message : err));
      await prisma.auditLog.create({
        data: { actorId: user.id, action: "user.password.reset.self", entityType: "user", entityId: user.id, summary: "Password reset by email link; signed out everywhere" },
      });
    },
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // extend at most once a day
    freshAge: 60 * 15, // password / 2FA changes need a login in the last 15 minutes
    cookieCache: { enabled: true, maxAge: 60 }, // short, so revoked sessions end quickly
  },

  databaseHooks: {
    session: {
      create: {
        // A staff login given until a day: after it there is no sign-in. Said only after the right password.
        before: async (session) => {
          const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { role: true, staffAccess: { select: { validUntil: true } } } });
          if (user?.role === "staff" && loginOver(user.staffAccess?.validUntil, new Date())) throw new APIError("FORBIDDEN", { code: "LOGIN_ENDED", message: "This login has ended. Ask the office." });
        },
      },
    },
  },

  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 100,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/two-factor/*": { window: 60, max: 5 },
      "/change-password": { window: 60, max: 5 },
      "/request-password-reset": { window: 600, max: 3 },
      "/reset-password": { window: 60, max: 5 },
    },
  },

  advanced: {
    useSecureCookies: isProd,
    // Behind Nginx in production: trust only the header Nginx sets.
    ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] },
  },

  hooks: {
    // Account lockout: refuse sign-in while the account is locked, before the password is checked.
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/sign-in/email") return;
      const until = await lockedUntil(ctx.body?.email);
      if (until) {
        throw new APIError("LOCKED", {
          code: "ACCOUNT_LOCKED",
          message: `Too many wrong passwords. Sign-in for this account is locked until ${formatTime(until)}. Try again later or ask an administrator.`,
        });
      }
    }),
    // Count wrong passwords; on a completed sign-in, clear the count and check the device.
    after: createAuthMiddleware(async (ctx) => {
      if (REVOKE_PATHS.has(ctx.path)) {
        const userId = ctx.context.session?.user.id;
        if (userId && !isAPIError(ctx.context.returned)) {
          // The change itself has succeeded; a failure here must not turn it into an error.
          await dropTelegramLink(userId, ctx.path === "/change-password" ? "password changed" : "signed out everywhere").catch((err) =>
            console.error("Could not remove the Telegram link:", err instanceof Error ? err.message : err),
          );
        }
        return;
      }
      if (!SIGN_IN_PATHS.has(ctx.path)) return;
      const returned = ctx.context.returned;
      const ip = getIP(ctx.request ?? ctx.headers ?? new Headers(), ctx.context.options);
      // Bookkeeping only: if it fails, the answer stays the same for every account (a 5xx only for
      // existing ones would tell an attacker which emails exist).
      try {
        if (ctx.path === "/sign-in/email") {
          if (isAPIError(returned)) {
            if (returned.statusCode === 401) await recordFailedSignIn(ctx.body?.email, ip);
            return;
          }
          await clearFailedSignIns(ctx.body?.email); // password was right (two-step may follow)
        }
        const session = ctx.context.newSession;
        if (session?.user && !isAPIError(returned)) {
          await recordSignIn(session.user.id, ctx.headers?.get("user-agent") ?? null, ip);
        }
      } catch (err) {
        console.error("Sign-in bookkeeping failed:", err instanceof Error ? err.message : err);
      }
    }),
  },

  plugins: [
    twoFactor({ issuer: "Executive Suite" }),
    admin({
      ac,
      roles: { superadmin: superadminRole, admin: adminRole, pa: paRole, executive: executiveRole, staff: staffRole },
      defaultRole: "pa",
      adminRoles: ["superadmin", "admin"],
    }),
    // Refuses passwords found in known data breaches. Only the first 5 characters of the
    // password's SHA-1 hash are sent (k-anonymity), never the password.
    haveIBeenPwned({ customPasswordCompromisedMessage: "This password has appeared in a data breach. Choose a different one." }),
    nextCookies(), // must stay last
  ],
});

export type Session = typeof auth.$Infer.Session;
