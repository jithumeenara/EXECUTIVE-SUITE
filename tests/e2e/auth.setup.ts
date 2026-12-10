import { expect, test as setup } from "@playwright/test";
import { authFile, demoLogin, type DemoRole } from "./helpers";

// Sign in once per role and save the session for the other tests.
// Sign-in is rate limited (5 per minute per IP): if a previous run used the quota,
// wait for the window to pass instead of weakening the limit.
setup.describe.configure({ timeout: 180_000 });

for (const role of ["superadmin", "admin", "pa", "executive"] as DemoRole[]) {
  setup(`sign in as ${role}`, async ({ page }) => {
    const { email, password } = demoLogin(role);
    for (let attempt = 0; attempt < 2; attempt++) {
      await page.goto("/login");
      await page.getByLabel("Email").fill(email);
      await page.getByLabel("Password").fill(password);
      await page.getByRole("button", { name: "Sign in" }).click();
      const result = await Promise.race([
        page.getByRole("heading", { level: 1, name: /Good (morning|afternoon|evening)/ }).waitFor().then(() => "ok" as const),
        page.getByText("Too many attempts").waitFor().then(() => "limited" as const),
      ]);
      if (result === "ok") break;
      await page.waitForTimeout(61_000);
    }
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Good (morning|afternoon|evening)/);
    await page.context().storageState({ path: authFile(role) });
  });
}
