import { expect, test, type Page } from "@playwright/test";
import { authFile } from "./helpers";

// A far-off date with no demo programmes, as when an executive asks about "the 28th next month".
const DAY = "2027-01-28";

async function fillProgramme(page: Page, title: string, venue: string, start: string, end: string) {
  await page.goto("/programmes/new");
  await page.getByLabel("Programme title").fill(title);
  await page.getByLabel("Venue").selectOption({ label: venue });
  await page.getByLabel("Official start").fill(`${DAY}T${start}`);
  await page.getByLabel("Official end").fill(`${DAY}T${end}`);
}

async function deleteProgramme(page: Page, url: string) {
  await page.goto(url);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Delete programme" }).click();
  await expect(page).toHaveURL(/\/programmes$/);
}

test.describe("checking a programme time before saving", () => {
  test.use({ storageState: authFile("pa") });

  test("shows the day, the leave-by time and a clash; a clash needs a reason", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const id = Date.now();
    const first = `E2E morning ${id}`;
    const second = `E2E noon ${id}`;
    const created: string[] = [];
    try {
      // 1. Morning programme at Varkala: the day is empty.
      await fillProgramme(page, first, "Varkala Municipal Hall (Thiruvananthapuram)", "09:00", "11:00");
      const panel = page.getByRole("region", { name: "Check for this day" });
      await expect(panel.getByText("Thursday, 28 January 2027")).toBeVisible();
      await expect(panel.getByText("No other programmes that day.")).toBeVisible();
      await page.getByRole("button", { name: "Create programme" }).click();
      await expect(page).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
      created.push(new URL(page.url()).pathname);

      // 2. Noon programme at Neendakara: the panel lists the morning programme and when to leave it (estimate from
      //    the demo Varkala → Neendakara travel plan, or from the distance).
      await fillProgramme(page, second, "Neendakara Harbour (Kollam)", "12:00", "13:00");
      await expect(panel.getByRole("listitem").filter({ hasText: `09:00–11:00 ${first}` })).toBeVisible();
      await expect(panel.getByText(/From “E2E morning \d+”: about .*\(estimate: (from an earlier travel plan|about \d+ km by road)/)).toBeVisible();
      await expect(panel.getByText(/Leave “E2E morning \d+” by \d\d:\d\d\./).first()).toBeVisible();
      await expect(page.getByLabel("Reason")).toHaveCount(0); // no serious clash, so no reason needed

      // 3. Same noon slot but at Vadakara (Kozhikode, 7+ hours away): a conflict.
      await page.getByLabel("Venue").selectOption({ label: "Vadakara Town Hall (Kozhikode)" });
      await expect(panel.locator("summary").filter({ hasText: "1 clash" })).toBeVisible();
      await expect(panel.getByRole("listitem").getByText(/needs about \d+ h .*estimate/)).toBeVisible();
      await page.getByRole("button", { name: "Create programme" }).click();
      await expect(page.getByText(/This time clashes with the day's plan/)).toBeVisible();
      await expect(page).toHaveURL(/\/programmes\/new$/);

      // 4. Saved on purpose, with a reason; the programme page shows the conflict.
      await page.getByLabel(/Save anyway/).check();
      await page.getByLabel("Reason").fill("Organisers fixed the time; checking a helicopter option.");
      await page.getByRole("button", { name: "Create programme" }).click();
      await expect(page).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
      created.push(new URL(page.url()).pathname);
      await expect(page.getByText(/Can't reach “E2E noon \d+” on time \(.* late\)/).first()).toBeVisible();

      // 5. The reason is in the audit log (the Global Administrator's).
      const admin = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("superadmin") });
      const ap = await admin.newPage();
      await ap.goto(`/settings/audit?q=${encodeURIComponent(second)}`);
      await expect(ap.getByText(/despite a clash: Organisers fixed the time/)).toBeVisible();
      await admin.close();
    } finally {
      for (const url of created.reverse()) await deleteProgramme(page, url);
    }
  });

  test("the slot check is for office staff only", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("executive") });
    const res = await ctx.request.get(`/api/programmes/check?executiveId=00000000-0000-7000-8000-000000000000&start=${DAY}T09:00&end=${DAY}T10:00`);
    expect(res.status()).toBe(403);
    await ctx.close();
  });
});
