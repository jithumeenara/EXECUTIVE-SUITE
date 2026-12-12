import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { authFile } from "./helpers";

const BASE = process.env.E2E_BASE_URL!;
/** "YYYY-MM-DDTHH:mm" in India time, as the datetime fields expect. */
const ist = (d: Date) => new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 16);
/** "YYYY-MM-DD" in India time, `days` from today. */
const istDay = (days: number) => ist(new Date(Date.now() + days * 86_400_000)).slice(0, 10);

/** DATABASE_URL from .env (test-only: checks what is stored, never what is shown). */
function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const line = readFileSync(join(process.cwd(), ".env"), "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith("DATABASE_URL="));
  if (!line) throw new Error("DATABASE_URL is not set");
  return line.slice("DATABASE_URL=".length).replace(/^["']|["']$/g, "");
}

test.describe("drivers and vehicles", () => {
  test.use({ storageState: authFile("pa") });

  test("office lists feed the car legs, phones are stored encrypted, renewals are flagged", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const id = Date.now();
    const driverName = `E2E Driver ${id}`;
    const registration = `KL 99 E ${id % 10_000}`;
    const shownRegistration = registration.replace(/\s+/g, " ");
    const db = new pg.Client({ connectionString: databaseUrl() });
    await db.connect();
    let journeyUrl = "";

    try {
      // Driver: licence ends in 10 days. Staff (drivers too) are added by an administrator in
      // Settings → Staff; the old address leads there. A PA cannot add them.
      await page.goto("/travel/fleet/drivers/new");
      await expect(page).not.toHaveURL(/\/settings\/staff\/new/);
      const lead = await browser.newContext({ baseURL: BASE, storageState: authFile("admin") });
      const lp = await lead.newPage();
      await lp.goto("/travel/fleet/drivers/new");
      await expect(lp).toHaveURL(/\/settings\/staff\/new$/);
      await lp.locator("label").filter({ hasText: /^Driver$/ }).click();
      await lp.getByLabel("Name").fill(driverName);
      await lp.getByLabel("Phone").fill("98470 12345");
      await lp.getByLabel("Driving licence number").fill("KL07 2020 7766554");
      await lp.getByLabel("Driving licence valid until").fill(istDay(10));
      await lp.getByRole("button", { name: "Add staff" }).click();
      await expect(lp).toHaveURL(/\/settings\/staff$/);
      await lead.close();
      await page.goto("/travel/fleet");
      const drivers = page.locator("section").filter({ has: page.getByRole("heading", { name: "Drivers" }) });
      const driverRow = drivers.locator("li").filter({ hasText: driverName });
      await expect(driverRow.getByText(/•••• 2345/)).toBeVisible();
      await expect(driverRow.getByText(/Licence ends/)).toBeVisible();

      // Vehicle: insurance ended yesterday; the new driver is its usual driver.
      await page.goto("/travel/fleet/vehicles/new");
      await page.getByLabel("Registration number").fill(registration);
      await page.getByLabel("Make and model").fill("Toyota Innova");
      await page.getByLabel("Insurance").fill(istDay(-1));
      await page.getByLabel("Usual driver").selectOption({ label: driverName });
      await page.getByRole("button", { name: "Add vehicle" }).click();
      await expect(page).toHaveURL(/\/travel\/fleet$/);
      const vehicles = page.locator("section").filter({ has: page.getByRole("heading", { name: "Vehicles" }) });
      await expect(vehicles.locator("li").filter({ hasText: shownRegistration }).getByText(/Insurance expired/)).toBeVisible();

      // The same registration twice is refused.
      await page.goto("/travel/fleet/vehicles/new");
      await page.getByLabel("Registration number").fill(registration.toLowerCase());
      await page.getByRole("button", { name: "Add vehicle" }).click();
      await expect(page.getByText("This vehicle is already in the list.").first()).toBeVisible();

      // Stored encrypted: neither the phone nor the licence number is in the row.
      const { rows: stored } = await db.query(`SELECT * FROM drivers WHERE name = $1`, [driverName]);
      expect(stored).toHaveLength(1);
      const storedText = JSON.stringify(stored[0]);
      expect(storedText).not.toContain("12345");
      expect(storedText).not.toContain("7766554");

      // Plan a car leg with only the vehicle picked: its usual driver is used.
      const now = Date.now();
      await page.goto("/travel/new");
      await page.getByRole("textbox", { name: "From *" }).fill(`E2E Fleet ${id}`);
      await page.getByRole("textbox", { name: "To *" }).fill("E2E Kochi");
      await page.getByRole("textbox", { name: "Departure *" }).fill(ist(new Date(now + 26 * 3600_000)));
      await page.getByRole("textbox", { name: "Arrival *" }).fill(ist(new Date(now + 28 * 3600_000)));
      await page.getByLabel("Mode").selectOption("ROAD_ARRANGED_CAR");
      await page.getByLabel("Vehicle", { exact: true }).selectOption({ label: `${shownRegistration} · Toyota Innova` });
      await expect(page.getByLabel("Vehicle number")).toHaveCount(0);
      await page.getByRole("button", { name: "Plan journey" }).click();
      await expect(page).toHaveURL(/\/travel\/[0-9a-f-]{36}$/);
      journeyUrl = new URL(page.url()).pathname;
      await expect(page.getByText(`Driver ${driverName}`)).toBeVisible();
      await expect(page.getByText(shownRegistration).first()).toBeVisible();
      await expect(page.getByRole("link", { name: "Call driver" })).toHaveAttribute("href", "tel:9847012345");

      const { rows: legs } = await db.query(
        `SELECT s.* FROM journey_segments s JOIN drivers d ON d.id = s."driverId" WHERE d.name = $1`,
        [driverName],
      );
      expect(legs).toHaveLength(1);
      expect(JSON.stringify(legs[0])).not.toContain("12345");

      // Office dashboard reminds about both documents.
      const admin = await browser.newContext({ baseURL: BASE, storageState: authFile("admin") });
      const ap = await admin.newPage();
      await ap.goto("/");
      await expect(ap.getByText(/Documents to renew: (?:[2-9]|\d{2,})/)).toBeVisible();
      await admin.close();

      // The executive cannot open the lists.
      const exec = await browser.newContext({ baseURL: BASE, storageState: authFile("executive") });
      const ep = await exec.newPage();
      await ep.goto("/travel/fleet");
      await expect(ep).toHaveURL(/\/\?denied=1$/);
      await exec.close();
    } finally {
      if (journeyUrl) {
        await page.goto(journeyUrl);
        page.once("dialog", (d) => d.accept());
        await page.getByRole("button", { name: "Delete journey" }).click();
        await expect(page).toHaveURL(/\/travel$/);
      }
      await db.query(`DELETE FROM vehicles WHERE registration LIKE 'KL99E%' OR registration LIKE 'KL 99 E%'`);
      await db.query(`DELETE FROM drivers WHERE name LIKE 'E2E Driver %'`);
      await db.end();
    }
  });
});
