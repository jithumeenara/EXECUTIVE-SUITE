import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

test.describe("programme list: PA filter", () => {
  test("the Lead PA narrows the list to one PA's executives; a PA does not get the filter", async ({ browser }) => {
    const admin = await browser.newContext({ storageState: authFile("admin") });
    const page = await admin.newPage();
    await page.goto("/programmes?view=all&q=Coastal");
    const select = page.getByLabel("PA", { exact: true });
    await select.selectOption({ label: "Anu (PA)" });
    await expect(page).toHaveURL(/pa=/);
    await expect(page.getByRole("link", { name: /Coastal safety review/ }).first()).toBeVisible();
    // The search keeps the PA, and a made-up PA id is ignored (no error, the whole list).
    await expect(page.locator('form[role="search"] input[name="pa"]')).toHaveCount(1);
    await page.goto("/programmes?view=all&q=Coastal&pa=not-a-user");
    await expect(page.getByRole("link", { name: /Coastal safety review/ }).first()).toBeVisible();
    await expect(page.getByLabel("PA", { exact: true })).toHaveValue("");
    await admin.close();

    const pa = await browser.newContext({ storageState: authFile("pa") });
    const paPage = await pa.newPage();
    await paPage.goto("/programmes");
    await expect(paPage.getByLabel("PA", { exact: true })).toHaveCount(0);
    await pa.close();
  });
});
