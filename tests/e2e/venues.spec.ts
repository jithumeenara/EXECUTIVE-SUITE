import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

test.describe("venue form: position from a Google Maps link", () => {
  test.use({ storageState: authFile("pa") });

  test("a full link fills latitude, longitude and an empty name; a bad link explains why", async ({ page }) => {
    await page.goto("/venues/new");
    const link = page.getByLabel("Google Maps link");
    const status = page.locator("[role=status]").filter({ hasText: /Found|link|position/ });

    await link.fill("https://example.com/maps/@8.7,76.7,15z");
    await page.getByRole("button", { name: "Fetch" }).click();
    await expect(page.getByText("Paste a Google Maps link")).toBeVisible();

    await link.fill("https://www.google.com/maps/place/Vadakara+Town+Hall");
    await page.getByRole("button", { name: "Fetch" }).click();
    await expect(page.getByText(/with no map position/)).toBeVisible();
    // Without a Places API key the place it names goes to an empty Address, and nothing else is filled.
    await expect(page.getByLabel("Address")).toHaveValue("Vadakara Town Hall");
    await expect(page.getByLabel("Latitude")).toHaveValue("");

    await link.fill("https://www.google.com/maps/place/E2E+Harbour+Gate/@8.73,76.70,17z/data=!3m1!4b1!4m6!3m5!8m2!3d8.7379!4d76.7163");
    await link.press("Enter"); // fetches, does not submit the venue form
    await expect(status).toContainText("Found 8.7379, 76.7163");
    await expect(status).toContainText("Exact: the place's pin");
    await expect(status.getByRole("link")).toHaveAttribute("href", /^https:\/\/www\.google\.com\/maps\/place\/E2E\+Harbour\+Gate/);
    await expect(page.getByLabel("Latitude")).toHaveValue("8.7379");
    await expect(page.getByLabel("Longitude")).toHaveValue("76.7163");
    await expect(page.getByLabel("Venue name")).toHaveValue("E2E Harbour Gate");
    await expect(page).toHaveURL(/\/venues\/new$/);

    // The numbers Google Maps shows for a dropped pin work too (no request, no key).
    await link.fill("8.3799, 76.9905");
    await page.getByRole("button", { name: "Fetch" }).click();
    await expect(status).toContainText("Exact: the numbers pasted");
    await expect(page.getByLabel("Latitude")).toHaveValue("8.3799");
    await expect(page.getByLabel("Longitude")).toHaveValue("76.9905");
  });
});
