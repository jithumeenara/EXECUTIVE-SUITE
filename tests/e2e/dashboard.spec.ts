import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

// IST wall-clock "YYYY-MM-DDTHH:mm" for a moment `offsetMin` from now (input type=datetime-local).
const istInput = (offsetMin: number) => new Date(Date.now() + (330 + offsetMin) * 60_000).toISOString().slice(0, 16);
const istHour = () => new Date(Date.now() + 330 * 60_000).getUTCHours();

test.describe("Dashboard", () => {
  test.use({ storageState: authFile("pa") });

  test("asks about a programme whose time has passed and records that it took place", async ({ page }) => {
    test.skip(istHour() < 3, "needs a programme earlier today (IST)");
    const title = `Queue check ${Date.now()}`;
    await page.goto("/programmes/new");
    await page.getByLabel("Programme title").fill(title);
    await page.getByLabel("Official start").fill(istInput(-150));
    await page.getByLabel("Official end").fill(istInput(-120));
    await page.getByRole("button", { name: "Create programme" }).click();
    // At some hours of the day this slot overlaps the demo programmes: the clash check then asks for a reason.
    const heading = page.getByRole("heading", { level: 1, name: title });
    const saveAnyway = page.getByRole("checkbox", { name: /Save anyway/ });
    await expect(heading.or(saveAnyway)).toBeVisible();
    // Only when the save was refused (still on the form): the live slot check can show the box briefly.
    if (/\/programmes\/new/.test(page.url()) && (await saveAnyway.isVisible())) {
      await saveAnyway.check();
      await page.getByLabel("Reason", { exact: true }).fill("E2E test slot, clash intended");
      await page.getByRole("button", { name: "Create programme" }).click();
    }
    await expect(heading).toBeVisible();
    const programmeUrl = page.url();

    await page.goto("/");
    const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Needs you" }) });
    const row = card.getByRole("listitem").filter({ hasText: title });
    await expect(row).toContainText("take place?");
    await row.getByRole("button", { name: "Yes, it took place" }).click();
    await expect(card.getByText(title)).toHaveCount(0);

    // Status history shows both steps; official times are unchanged.
    await page.goto(programmeUrl);
    await expect(page.getByText("Completed").first()).toBeVisible();
    await expect(page.getByText("Confirmed afterwards from the dashboard").first()).toBeVisible();

    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete programme" }).click();
    await expect(page).toHaveURL(/\/programmes$/);
  });

  test("live-refresh marker needs a session and changes when something is saved", async ({ page, playwright }) => {
    const anon = await playwright.request.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: { cookies: [], origins: [] } });
    expect((await anon.get("/api/live", { maxRedirects: 0 })).status()).toBe(307); // no cookie: sent to login
    const forged = await anon.get("/api/live", { maxRedirects: 0, headers: { cookie: "better-auth.session_token=forged.value" } });
    expect(forged.status()).toBe(401); // cookie present but not a real session
    await anon.dispose();

    const first = await (await page.request.get("/api/live")).json();
    expect(first.v).toMatch(/^[A-Za-z0-9_-]{22}$/);
    // Any saved change (here: tick and untick a task) moves the marker.
    await page.goto("/tasks?show=all");
    const done = page.getByRole("button", { name: /Mark “Confirm harbour security clearance” as done/ });
    const undo = page.getByRole("button", { name: /Mark “Confirm harbour security clearance” as not done/ });
    await expect(done.or(undo)).toBeVisible();
    const wasDone = await undo.isVisible();
    await (wasDone ? undo : done).click();
    await expect(async () => {
      const now = await (await page.request.get("/api/live")).json();
      expect(now.v).not.toBe(first.v);
    }).toPass();
    await (wasDone ? done : undo).click(); // put it back
    await expect(wasDone ? undo : done).toBeVisible();
  });
});

test.describe("Pickup board", () => {
  test.use({ storageState: authFile("pa") });

  /** Put the demo pickup (Rahim at Kollam Junction, tomorrow) back to "Pickup confirmed". */
  async function restore(page: import("@playwright/test").Page) {
    await page.goto("/travel/pickups?range=tomorrow");
    await page.getByRole("link", { name: /Kollam Junction, platform 1 exit/ }).first().click();
    await page.getByRole("listitem").filter({ hasText: "Rahim" }).getByRole("link", { name: "Edit" }).click();
    await page.getByLabel("Pickup", { exact: true }).selectOption({ label: "Pickup confirmed" });
    await page.getByRole("button", { name: "Save leg" }).click();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  }

  test("driver arrived sends the executive the pickup card", async ({ page, browser }) => {
    test.setTimeout(150_000);
    await restore(page);
    await page.goto("/travel/pickups?range=tomorrow");
    const confirmed = page.locator("section").filter({ has: page.getByRole("heading", { name: "Pickup confirmed" }) });
    const card = confirmed.getByRole("listitem").filter({ hasText: "Rahim" });
    await expect(card).toBeVisible();
    await expect(card.getByRole("link", { name: "Call Rahim" })).toHaveAttribute("href", "tel:+919000000002");
    await card.getByText("Card for the executive").click();
    await expect(card.getByText("Vehicle: KL 02 CD 5678")).toBeVisible();
    await card.getByRole("button", { name: "Driver arrived" }).click();

    const arrived = page.locator("section").filter({ has: page.getByRole("heading", { name: "Driver arrived" }) });
    const moved = arrived.getByRole("listitem").filter({ hasText: "Rahim" });
    await expect(moved).toBeVisible();

    // The executive sees the card in their notifications.
    const exec = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("executive") });
    const ep = await exec.newPage();
    await ep.goto("/notifications");
    await expect(ep.getByText("Your car is here").first()).toBeVisible();
    await expect(ep.getByText(/Driver: Rahim \(phone on the trip page\)/).first()).toBeVisible();
    // The phone is not stored in the notification; the call button reads it from the trip.
    await expect(ep.getByRole("link", { name: "Call Rahim" }).first()).toHaveAttribute("href", "tel:+919000000002");
    await exec.close();

    await moved.getByText("Card for the executive").click();
    await moved.getByRole("button", { name: "Send again" }).click();
    await expect(arrived.getByRole("listitem").filter({ hasText: "Rahim" })).toBeVisible();

    await restore(page);
  });

  test("executives cannot open the board", async ({ browser }) => {
    const exec = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("executive") });
    const ep = await exec.newPage();
    await ep.goto("/travel/pickups");
    await expect(ep).not.toHaveURL(/\/travel\/pickups/);
    await exec.close();
  });
});

test.describe("Tasks", () => {
  test.use({ storageState: authFile("pa") });

  test("filter by priority and due date, keeping the other filters", async ({ page }) => {
    await page.goto("/tasks?show=all");
    await page.getByLabel("Priority").selectOption("HIGH");
    await expect(page).toHaveURL(/priority=HIGH/);
    await expect(page.getByText("Call Vadakara organisers about the 13:00 timing")).toBeVisible();
    await expect(page.getByText("Prepare speech notes for development meeting")).toHaveCount(0);
    await page.getByLabel("Due").selectOption("none");
    await expect(page).toHaveURL(/priority=HIGH.*due=none|due=none.*priority=HIGH/);
    await expect(page.getByText("No tasks here")).toBeVisible();
    await page.getByRole("link", { name: "Clear filters" }).click();
    await expect(page.getByText("Prepare speech notes for development meeting")).toBeVisible();
    // Bad values are ignored, not trusted.
    await page.goto("/tasks?show=all&priority=%27%3Bdrop&who=..%2F..&due=x");
    await expect(page.getByText("Prepare speech notes for development meeting")).toBeVisible();
  });

  test("a task shows its completion history", async ({ page }) => {
    await page.goto("/tasks?show=all");
    const done = page.getByRole("button", { name: /Mark “Send venue confirmation to collectorate” as done/ });
    const undo = page.getByRole("button", { name: /Mark “Send venue confirmation to collectorate” as not done/ });
    await expect(done.or(undo)).toBeVisible();
    if (await done.isVisible()) {
      await done.click();
      await expect(undo).toBeVisible();
    }
    await undo.click();
    await expect(done).toBeVisible();
    await done.click(); // back to its seeded state (done)
    await expect(undo).toBeVisible();
    await page.getByRole("link", { name: "Send venue confirmation to collectorate" }).click();
    const history = page.locator("section").filter({ has: page.getByRole("heading", { name: "History" }) });
    await expect(history.getByText("Reopened task “Send venue confirmation to collectorate”").first()).toBeVisible();
    await expect(history.getByText("Completed task “Send venue confirmation to collectorate”").first()).toBeVisible();
  });
});

test.describe("Day report", () => {
  test("PAs see the printable schedule and summary; executives cannot open it", async ({ browser }) => {
    const pa = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("pa") });
    const p = await pa.newPage();
    await p.goto("/reports/day");
    await expect(p.getByRole("heading", { name: "Daily schedule" })).toBeVisible();
    await expect(p.getByRole("heading", { name: "End-of-day summary" })).toBeVisible();
    await expect(p.getByRole("button", { name: "Print" })).toBeVisible();
    await pa.close();

    const ex = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("executive") });
    const e = await ex.newPage();
    await e.goto("/reports/day");
    await expect(e).not.toHaveURL(/\/reports\/day/);
    await ex.close();
  });
});

test.describe("Audit log", () => {
  test("search, export (recorded) and access limits", async ({ browser }) => {
    const admin = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("superadmin") });
    const a = await admin.newPage();
    const res = await a.request.get("/api/audit/export?type=task");
    expect(res.status()).toBe(200);
    expect(res.headers()["content-disposition"]).toContain("attachment");
    const csv = await res.text();
    expect(csv.split("\r\n")[0]).toContain("Time (IST),Person,Email,Action,Type");
    await a.goto("/settings/audit?q=Exported&type=audit");
    await expect(a.getByText(/Exported \d+ audit entries \(filtered\)/).first()).toBeVisible();
    await a.goto("/settings/audit?type=bogus&from=not-a-date");
    await expect(a.getByLabel("Type")).toHaveValue("");
    await admin.close();

    const pa = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("pa") });
    const p = await pa.newPage();
    expect((await p.request.get("/api/audit/export", { maxRedirects: 0 })).status()).toBe(403);
    await pa.close();
  });
});

test.describe("Programme list and venues", () => {
  test.use({ storageState: authFile("pa") });

  test("conflicts view and markers, jump to a date, programmes held at a venue", async ({ page }) => {
    await page.goto("/programmes?view=conflicts");
    const row = page.getByRole("link", { name: /Public meeting/ }).first();
    await expect(row).toBeVisible();
    await expect(row.getByRole("img", { name: "Conflict" })).toBeVisible();
    await expect(page.getByRole("link", { name: /District development meeting/ })).toHaveCount(0); // tomorrow: no critical conflict

    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    await page.goto(`/programmes?date=${today}`);
    await expect(page.getByRole("link", { name: "Coastal safety review" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: "Show all" })).toBeVisible();

    await page.goto("/venues?q=Varkala");
    await page.getByRole("link", { name: /Varkala Municipal Hall/ }).first().click();
    const held = page.locator("section").filter({ has: page.getByRole("heading", { name: "Programmes held here" }) });
    await expect(held.getByText("Coastal safety review")).toBeVisible();
  });
});
