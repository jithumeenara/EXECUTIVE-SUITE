import { expect, test } from "@playwright/test";
import { demoLogin, freshIp } from "./helpers";

// Offline view (research item 14): today only, read only, no phone numbers, wiped on sign-out.

test.describe("offline view of today", () => {
  // Own session (signed in here), so signing out at the end does not end the shared test session.
  test.use({ storageState: { cookies: [], origins: [] }, viewport: { width: 390, height: 844 }, extraHTTPHeaders: freshIp() });

  test("the executive keeps today's schedule when the network drops", async ({ page, context }) => {
    test.setTimeout(120_000);
    const { email, password } = demoLogin("executive");
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(password);
    await page.getByRole("button", { name: "Sign in" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText(/Good (morning|afternoon|evening)/);
    await expect(page.getByRole("link", { name: "Coastal safety review" }).first()).toBeVisible();

    // The saved copy: today's programmes, no phone numbers.
    const saved = await page.waitForFunction(() => localStorage.getItem("es.offlineDay.v1"));
    const copy = JSON.parse((await saved.jsonValue()) as string);
    expect(copy.items.map((i: { title: string }) => i.title)).toContain("Coastal safety review");
    expect(JSON.stringify(copy)).not.toMatch(/\+91|90000/);

    // The service worker that serves the offline page is ready.
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });

    // Offline: a banner with the saved schedule.
    await context.setOffline(true);
    await expect(page.getByText("You are offline.")).toBeVisible();
    await page.getByRole("button", { name: /Show today’s schedule/ }).click();
    await expect(page.getByRole("status").getByText("Coastal safety review")).toBeVisible();

    // Opening a page while offline shows the offline page with the same copy.
    await page.reload();
    await expect(page.getByRole("heading", { name: "Executive Suite · Offline" })).toBeVisible();
    await expect(page.getByText("Coastal safety review")).toBeVisible();
    await expect(page.getByText(/read only · saved at/)).toBeVisible();

    // Back online, signing out wipes the copy.
    await context.setOffline(false);
    await page.goto("/more");
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect.poll(() => page.evaluate(() => localStorage.getItem("es.offlineDay.v1"))).toBeNull();
  });
});
