import "server-only";
import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { admin, twoFactor } from "better-auth/plugins";
import { prisma } from "@/lib/db";
import { ac, adminRole, executiveRole, paRole, superadminRole } from "@/lib/permissions";

const isProd = process.env.NODE_ENV === "production";

export const auth = betterAuth({
  appName: "Executive Suite",
  database: prismaAdapter(prisma, { provider: "postgresql" }),

  emailAndPassword: {
    enabled: true,
    // No public sign-up: an administrator creates every account (Settings → Users).
    disableSignUp: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
  },

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // extend at most once a day
    freshAge: 60 * 15, // password / 2FA changes need a login in the last 15 minutes
    cookieCache: { enabled: true, maxAge: 60 }, // short, so revoked sessions end quickly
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
    },
  },

  advanced: {
    useSecureCookies: isProd,
    // Behind Nginx in production: trust only the header Nginx sets.
    ipAddress: { ipAddressHeaders: ["x-real-ip", "x-forwarded-for"] },
  },

  plugins: [
    twoFactor({ issuer: "Executive Suite" }),
    admin({
      ac,
      roles: { superadmin: superadminRole, admin: adminRole, pa: paRole, executive: executiveRole },
      defaultRole: "pa",
      adminRoles: ["superadmin", "admin"],
    }),
    nextCookies(), // must stay last
  ],
});

export type Session = typeof auth.$Infer.Session;
