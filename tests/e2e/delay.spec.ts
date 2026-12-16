import { expect, test, type Page } from "@playwright/test";
import { authFile } from "./helpers";

// Delay propagation: running over at one stop shows "late by N" on the later ones.
// Official times never move.

// A past day: running over can be recorded only once the programme's day has come.
const DAY = "2026-02-17";
const VENUE = "District Collectorate (Kollam)";

async function create(page: Page, title: string, start: string, end: string) {
  await page.goto("/programmes/new");
  await page.getByLabel("Programme title").fill(title);
  await page.getByLabel("Venue", { exact: true }).selectOption({ label: VENUE });
  await page.getByLabel("Official start").fill(`${DAY}T${start}`);
  await page.getByLabel("Official end").fill(`${DAY}T${end}`);
  await page.getByLabel("Status").selectOption("CONFIRMED");
  await page.getByRole("button", { name: "Create programme" }).click();
  await expect(page).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname;
}

test.describe("delay propagation", () => {
  test.use({ storageState: authFile("pa") });

  test("+30 min at the first stop makes the next ones late, official times stay", async ({ page }) => {
    test.setTimeout(150_000);
    const id = Date.now();
    const urls: string[] = [];
    try {
      urls.push(await create(page, `E2E Delay first ${id}`, "10:00", "11:00"));
      urls.push(await create(page, `E2E Delay second ${id}`, "11:15", "12:00"));
      urls.push(await create(page, `E2E Delay third ${id}`, "12:10", "13:00"));

      // Nothing late yet.
      await page.goto(`/travel?date=${DAY}`);
      await expect(page.getByRole("link", { name: `E2E Delay third ${id}` }).first()).toBeVisible();
      await expect(page.getByText(/Late by/)).toHaveCount(0);

      // The first runs 30 minutes over.
      await page.goto(urls[0]);
      await page.getByRole("button", { name: "+30 min", exact: true }).click();
      await expect(page.getByText(/Running over|official end/i).first()).toBeVisible();

      // Same venue, so no travel: second starts 15 min late (11:30), third 5 min late (12:15).
      await page.goto(urls[1]);
      // Alerts are one line (asked for on 16 Dec 2026); a tap shows them all.
      const alerts = page.getByRole("main").locator("summary:has(.alert-shake)");
      await alerts.click();
      await expect(page.getByText(`“E2E Delay second ${id}” may start 15 min late`).filter({ visible: true })).toBeVisible();
      await expect(page.getByText(`Expected about 11:30 instead of 11:15, because of the delay at “E2E Delay first ${id}”`)).toBeVisible();
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(`E2E Delay second ${id}`);
      await expect(page.getByText("11:15–12:00").first()).toBeVisible(); // official time unchanged
      await page.goto(`/travel?date=${DAY}`);
      await expect(page.getByText("Late by 15 min")).toBeVisible();
      await expect(page.getByText("Late by 5 min")).toBeVisible();
      await alerts.click();
      await expect(page.getByText(`“E2E Delay third ${id}” may start 5 min late`).filter({ visible: true }).first()).toBeVisible();
    } finally {
      for (const url of urls) {
        await page.goto(url);
        page.once("dialog", (d) => d.accept());
        await page.getByRole("button", { name: "Delete programme" }).click();
        await expect(page).toHaveURL(/\/programmes$/);
      }
    }
  });
});
