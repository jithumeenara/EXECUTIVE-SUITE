import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

test.describe("venue form: position from a Google Maps link", () => {
  test.use({ storageState: authFile("pa") });

  test("a full link fills latitude, longitude and an empty name; a bad link explains why", async ({ page }) => {
    await page.goto("/venues/new");
    const link = page.getByLabel("Google Maps link");
    const status = page.locator("p[role=status]").filter({ hasText: /Found|link|position/ });

    await link.fill("https://example.com/maps/@8.7,76.7,15z");
    await page.getByRole("button", { name: "Fetch" }).click();
    await expect(page.getByText("Paste a Google Maps link")).toBeVisible();

    await link.fill("https://www.google.com/maps/place/Vadakara+Town+Hall");
    await page.getByRole("button", { name: "Fetch" }).click();
    await expect(page.getByText(/has no position in it/)).toBeVisible();

    await link.fill("https://www.google.com/maps/place/E2E+Harbour+Gate/@8.73,76.70,17z/data=!3m1!4b1!4m6!3m5!8m2!3d8.7379!4d76.7163");
    await link.press("Enter"); // fetches, does not submit the venue form
    await expect(status).toContainText("Found 8.7379, 76.7163");
    await expect(page.getByLabel("Latitude")).toHaveValue("8.7379");
    await expect(page.getByLabel("Longitude")).toHaveValue("76.7163");
    await expect(page.getByLabel("Venue name")).toHaveValue("E2E Harbour Gate");
    await expect(page).toHaveURL(/\/venues\/new$/);
  });
});
