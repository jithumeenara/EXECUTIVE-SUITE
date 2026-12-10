import { readFileSync } from "node:fs";
import { join } from "node:path";

export type DemoRole = "superadmin" | "admin" | "pa" | "executive";

/** Demo logins written by `npm run db:seed` (git-ignored). */
export function demoLogin(role: DemoRole): { email: string; password: string } {
  const all = JSON.parse(readFileSync(join(process.cwd(), ".dev", "demo-logins.json"), "utf8"));
  return all[role];
}

export const authFile = (role: DemoRole) => join(process.cwd(), ".dev", "auth", `${role}.json`);

/** Phone, tablet portrait, tablet landscape, desktop (definition of done). */
export const WIDTHS = [
  { name: "phone-390", width: 390, height: 844 },
  { name: "tablet-820", width: 820, height: 1180 },
  { name: "tablet-1180", width: 1180, height: 820 },
  { name: "desktop-1440", width: 1440, height: 900 },
] as const;
