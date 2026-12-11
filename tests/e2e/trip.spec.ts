import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

const BASE = process.env.E2E_BASE_URL!;
/** "YYYY-MM-DDTHH:mm" in India time, as the datetime fields expect. */
const ist = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 16);

test.describe("trip taps and average speed", () => {
  test.use({ storageState: authFile("pa") });

  test("departed / arrived give the average speed and alert the office when too fast", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const id = Date.now();
    const now = Date.now();
    const left = new Date(now - 2 * 3600_000);
    const reached = new Date(now - 30 * 60_000);
    const origin = `E2E Kollam ${id}`;

    await page.goto("/travel/new");
    await page.getByRole("textbox", { name: "From *" }).fill(origin);
    await page.getByRole("textbox", { name: "To *" }).fill("E2E Kochi");
    await page.getByRole("textbox", { name: "Departure *" }).fill(ist(left));
    await page.getByRole("textbox", { name: "Arrival *" }).fill(ist(reached));
    await page.getByLabel("Distance (km)").fill("120");
    await page.getByRole("button", { name: "Plan journey" }).click();
    await expect(page).toHaveURL(/\/travel\/[0-9a-f-]{36}$/);
    const journeyUrl = new URL(page.url()).pathname;

    try {
      const trip = page.locator("section").filter({ has: page.getByRole("heading", { name: "Trip" }) });
      await expect(trip.getByText("120 km")).toBeVisible();
      await expect(trip.getByRole("button", { name: "Departed now" })).toBeVisible();

      // Arrival before departure is refused with a message, not an error page.
      await trip.getByText("Enter a different time").click();
      const other = trip.locator("details");
      await other.getByLabel("What").selectOption("arrived");
      await other.getByLabel("Time").fill(ist(reached));
      await other.getByRole("button", { name: "Save time" }).click();
      await expect(other.getByText("Record the departure first.")).toBeVisible();

      // The real times: 120 km in 1 h 30 min = 80 km/h, above the default 70 km/h limit.
      await other.getByLabel("What").selectOption("departed");
      await other.getByLabel("Time").fill(ist(left));
      await other.getByRole("button", { name: "Save time" }).click();
      await expect(other.getByText(/Departure recorded at/)).toBeVisible();
      await expect(trip.getByRole("button", { name: "Arrived now" })).toBeVisible();
      await other.getByLabel("What").selectOption("arrived");
      await other.getByLabel("Time").fill(ist(reached));
      await other.getByRole("button", { name: "Save time" }).click();
      await expect(other.getByText(/Average speed 80 km\/h, above the 70 km\/h limit: the office has been alerted/)).toBeVisible();
      await expect(trip.getByText("Above 70 km/h")).toBeVisible();

      // A future time is refused.
      await other.getByLabel("Time").fill(ist(new Date(now + 3600_000)));
      await other.getByRole("button", { name: "Save time" }).click();
      await expect(other.getByText("That time is in the future.")).toBeVisible();

      // The admin (Lead PA) gets the alert; the executive does not.
      const admin = await browser.newContext({ baseURL: BASE, storageState: authFile("admin") });
      const ap = await admin.newPage();
      await ap.goto("/notifications");
      await expect(ap.getByText("Fast trip: 80 km/h average").first()).toBeVisible();
      await admin.close();
      const exec = await browser.newContext({ baseURL: BASE, storageState: authFile("executive") });
      const ep = await exec.newPage();
      await ep.goto("/notifications");
      await expect(ep.getByText("Fast trip: 80 km/h average")).toHaveCount(0);
      // The executive can see the trip and tap too (read-only otherwise).
      await ep.goto(journeyUrl);
      await expect(ep.getByText("80 km/h")).toBeVisible();
      await expect(ep.getByRole("button", { name: "Delete journey" })).toHaveCount(0);
      await exec.close();
    } finally {
      await page.goto(journeyUrl);
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: "Delete journey" }).click();
      await expect(page).toHaveURL(/\/travel$/);
    }
  });
});
