import { expect, test, type Locator } from "@playwright/test";
import { authFile } from "./helpers";

// Swipe a task right with a finger to complete it (and back to reopen). Short swipes and
// vertical moves do nothing; the tick box remains for mouse, keyboard and screen readers.

async function swipe(row: Locator, distance: number, dy = 0) {
  const box = (await row.boundingBox())!;
  const x = box.x + 20;
  const y = box.y + box.height / 2;
  const base = { pointerType: "touch", pointerId: 7, isPrimary: true, bubbles: true };
  await row.dispatchEvent("pointerdown", { ...base, clientX: x, clientY: y });
  for (let step = 1; step <= 5; step++) {
    await row.dispatchEvent("pointermove", { ...base, clientX: x + (distance * step) / 5, clientY: y + (dy * step) / 5 });
  }
  await row.dispatchEvent("pointerup", { ...base, clientX: x + distance, clientY: y + dy });
}

test.describe("swipe to complete", () => {
  test.use({ storageState: authFile("pa"), viewport: { width: 390, height: 844 }, hasTouch: true });

  test("a long right swipe completes a task; a short or vertical one does not", async ({ page }) => {
    test.setTimeout(120_000);
    const title = `E2E Swipe ${Date.now()}`;
    await page.goto("/tasks/new");
    await page.getByLabel("Title").fill(title);
    await page.getByRole("button", { name: "Add task" }).click();
    await expect(page).toHaveURL(/\/tasks$/);

    const row = page.locator("li[data-swipe-row]").filter({ hasText: title });
    try {
      await expect(row).toBeVisible();
      await swipe(row, 40); // too short
      await swipe(row, 5, 200); // scrolling
      await page.waitForTimeout(500);
      await expect(row.getByRole("button", { name: `Mark “${title}” as done` })).toBeVisible();

      await swipe(row, 250);
      // Done: it leaves the open list and appears under Done.
      await expect(page.locator("li[data-swipe-row]").filter({ hasText: title })).toHaveCount(0);
      await page.goto("/tasks?show=done");
      const doneRow = page.locator("li[data-swipe-row]").filter({ hasText: title });
      await expect(doneRow.getByRole("button", { name: `Mark “${title}” as not done` })).toBeVisible();

      // Swipe again to reopen.
      await swipe(doneRow, 250);
      await expect(page.locator("li[data-swipe-row]").filter({ hasText: title })).toHaveCount(0);
    } finally {
      await page.goto("/tasks?show=all");
      await page.getByRole("link", { name: title }).click();
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: "Delete task" }).click();
      await expect(page).toHaveURL(/\/tasks$/);
    }
  });
});
