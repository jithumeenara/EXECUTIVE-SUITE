import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { APIError, createAuthMiddleware, isAPIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { haveIBeenPwned, twoFactor, username } from "better-auth/plugins";
import { prisma } from "@/lib/db";
import { isOver } from "@/lib/people";
import { MAIL_MAX, PASSWORD_MAX, PASSWORD_MIN, isLoginName } from "@/lib/login-name";
import { noteCodeLock } from "@/server/two-step-guard";
import { clearFailedSignIns, clientAddress, lockedUntil, recordFailedSignIn } from "@/server/sign-in-guard";

const isProd = process.env.NODE_ENV === "production";

// Sign-in with a mail ID (or a name from before) and password. No sign-up: the Global Admin makes every login
// (src/server/accounts.ts). Over HTTP only sign-in, sign-out and the session are open
// (src/app/api/auth/[...all]/route.ts); everything else goes through Server Actions.
export const auth = betterAuth({
  appName: "Executive Suite",
  database: prismaAdapter(prisma, { provider: "postgresql" }),

  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: PASSWORD_MIN,
    maxPasswordLength: PASSWORD_MAX,
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // extended at most once a day
    freshAge: 60 * 15,
    // No cookie cache: a removed session or a switched-off login ends at once everywhere.
    cookieCache: { enabled: false },
  },

  databaseHooks: {
    session: {
      create: {
        // A switched-off login gets no session. Said only after the right password.
        before: async (session) => {
          const user = await prisma.user.findUnique({ where: { id: session.userId }, select: { active: true, untilDay: true } });
          if (!user?.active || isOver(user.untilDay)) throw new APIError("FORBIDDEN", { code: "SWITCHED_OFF", message: "This login is switched off." });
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
      "/sign-in/username": { window: 60, max: 5 },
      "/two-factor/*": { window: 60, max: 10 },
    },
  },

  advanced: {
    useSecureCookies: isProd,
    // Behind Nginx in production: trust only the header Nginx sets (proxy_set_header X-Real-IP
    // $remote_addr), never X-Forwarded-For, whose first value the client chooses.
    ipAddress: { ipAddressHeaders: ["x-real-ip"] },
  },

  hooks: {
    // Lockout: refuse while the name is locked, before the password is checked.
    before: createAuthMiddleware(async (ctx) => {
      // The second step over HTTP is only for signing in, and every sign-in asks for a code: no
      // "trust this device". Turning two-step on goes through a Server Action (settings/security).
      if (ctx.path.startsWith("/two-factor/verify-") && ctx.request && (ctx.body?.trustDevice || ctx.body?.disableSession || ctx.getCookie(ctx.context.authCookies.sessionToken.name)))
        throw new APIError("BAD_REQUEST", { code: "NOT_HERE", message: "Not possible here." });
      if (ctx.path !== "/sign-in/username") return;
      const until = await lockedUntil(ctx.body?.username, clientAddress(ctx.headers));
      if (until) throw new APIError("LOCKED", { code: "ACCOUNT_LOCKED", message: "Too many wrong passwords. Try again later." });
    }),
    // Count wrong passwords; clear the count after the right one.
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path.startsWith("/two-factor/verify-") && isAPIError(ctx.context.returned)) {
        await noteCodeLock().catch((err) => console.error("Code lock could not be noted:", err instanceof Error ? err.message : err));
        return;
      }
      if (ctx.path !== "/sign-in/username") return;
      const returned = ctx.context.returned;
      // Bookkeeping only: a failure here must not change the answer (that would show which names exist).
      try {
        if (isAPIError(returned)) {
          if (returned.statusCode === 401) await recordFailedSignIn(ctx.body?.username, clientAddress(ctx.headers));
          return;
        }
        await clearFailedSignIns(ctx.body?.username, clientAddress(ctx.headers));
      } catch (err) {
        console.error("Sign-in bookkeeping failed:", err instanceof Error ? err.message : err);
      }
    }),
  },

  plugins: [
    username({ minUsernameLength: 3, maxUsernameLength: MAIL_MAX, usernameValidator: isLoginName }),
    // Refuses passwords found in known data breaches. Only the first 5 characters of the password's
    // SHA-1 hash are sent (k-anonymity), never the password.
    haveIBeenPwned({ customPasswordCompromisedMessage: "This password has appeared in a data breach. Choose a different one." }),
    // Two-step sign-in for every login: a code app and spare codes, never a message.
    twoFactor({ issuer: "Executive Suite", backupCodeOptions: { storeBackupCodes: "encrypted" } }),
    nextCookies(), // must stay last
  ],
});
