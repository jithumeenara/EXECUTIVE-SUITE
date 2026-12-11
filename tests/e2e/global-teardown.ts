import { execFileSync } from "node:child_process";
import { restoreSystemSettings } from "./settings-guard";

export default async function globalTeardown() {
  await restoreSystemSettings();
  // Accounts the tests made (e2e-…@test.local) are deleted, so the Users list stays clean.
  try {
    execFileSync(process.platform === "win32" ? "npm.cmd" : "npm", ["run", "-s", "test:cleanup"], { stdio: "inherit", shell: process.platform === "win32" });
  } catch {
    console.warn("Could not delete the test accounts; run `npm run test:cleanup`.");
  }
}
