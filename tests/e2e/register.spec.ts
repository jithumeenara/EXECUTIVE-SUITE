import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test } from "@playwright/test";
import pg from "pg";
import { authFile } from "./helpers";

// Invitation register, programme brief, and the day report's change log and "Restricted" marking.

const BASE = process.env.E2E_BASE_URL!;
const FUTURE_DAY = "2027-03-11";

function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const line = readFileSync(join(process.cwd(), ".env"), "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith("DATABASE_URL="));
  if (!line) throw new Error("DATABASE_URL is not set");
  return line.slice("DATABASE_URL=".length).replace(/^["']|["']$/g, "");
}

const istToday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
const istYesterday = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(Date.now() - 86_400_000));

test.describe("invitation register", () => {
  test.use({ storageState: authFile("pa"), viewport: { width: 1440, height: 900 } });

  test("register, see the clash, decline with a regret; accept another and add it to the schedule", async ({ page, browser }) => {
    test.setTimeout(240_000);
    const id = Date.now();
    const clashing = `E2E School annual day ${id}`;
    const accepted = `E2E Library opening ${id}`;
    const db = new pg.Client({ connectionString: databaseUrl() });
    await db.connect();
    try {
      // 1. Register an invitation for today at 13:30, reply overdue.
      await page.goto("/invitations/new");
      await page.getByLabel("Event").fill(clashing);
      await page.getByLabel("Invited by").fill("K. Menon");
      await page.getByLabel("Organisation").fill("Govt. HSS Vadakara");
      await page.getByLabel("Starts").fill(`${istToday()}T13:30`);
      await page.getByLabel("Ends").fill(`${istToday()}T14:30`);
      await page.getByLabel("Reply by").fill(istYesterday());
      await page.getByLabel("Organiser phone").fill("+91 94470 00001");
      await page.getByRole("button", { name: "Add to register" }).click();
      await expect(page).toHaveURL(/\/invitations\/[0-9a-f-]{36}$/);
      const clashUrl = new URL(page.url()).pathname;
      await expect(page.getByRole("heading", { level: 1, name: clashing })).toBeVisible();
      await expect(page.getByText("Reply overdue")).toBeVisible();
      // The demo day has the Public meeting at 13:00: the register shows that day and the clash.
      const day = page.locator("section").filter({ has: page.getByRole("heading", { name: "That day" }) });
      await expect(day.getByRole("link", { name: /Public meeting/ })).toBeVisible();
      await expect(day.getByText("No clash with the schedule.")).toHaveCount(0);
      // The phone number never goes into the audit log.
      const audits = await db.query(`SELECT summary FROM audit_logs WHERE "entityType" = 'invitation' AND summary LIKE $1`, [`%${id}%`]);
      expect(audits.rowCount).toBeGreaterThan(0);
      expect(audits.rows.map((r) => r.summary).join(" ")).not.toContain("94470");

      // 2. The dashboard asks about the overdue reply.
      await page.goto("/");
      await expect(page.getByText(/invitations? needs? a reply soon/)).toBeVisible();
      await expect(page.getByText(/past the reply-by date/)).toBeVisible();

      // 3. Decline with a regret, then mark the regret as sent.
      await page.goto(clashUrl);
      await page.getByLabel("Note (optional)").fill("Regret: already at the Vadakara public meeting");
      await page.getByRole("button", { name: "Decline", exact: true }).click();
      const decision = page.locator("section").filter({ has: page.getByRole("heading", { name: "Decision" }) });
      await expect(decision.getByText("Declined", { exact: true })).toBeVisible();
      await expect(decision.getByText("Regret: already at the Vadakara public meeting")).toBeVisible();
      await page.getByRole("button", { name: "Mark regret as sent" }).click();
      await expect(decision.getByText(/^Sent /)).toBeVisible();
      await expect(page.getByText("Reply overdue")).toHaveCount(0);
      const history = page.locator("section").filter({ has: page.getByRole("heading", { name: "History" }) });
      await expect(history.getByText(/Reply sent to the organisers/)).toBeVisible();

      // 4. Another invitation, accepted and added to the schedule from the register.
      await page.goto("/invitations/new");
      await page.getByLabel("Event").fill(accepted);
      await page.getByLabel("Invited by").fill("Librarian");
      await page.getByLabel("Starts").fill(`${FUTURE_DAY}T18:00`);
      await page.getByLabel("Ends").fill(`${FUTURE_DAY}T19:00`);
      await page.getByLabel("Place").fill("Public Library, Kollam");
      await page.getByLabel("Letter or file number").fill(`LIB/${id}`);
      await page.getByRole("button", { name: "Add to register" }).click();
      await expect(page).toHaveURL(/\/invitations\/[0-9a-f-]{36}$/);
      const acceptedUrl = new URL(page.url()).pathname;
      await expect(page.getByText("No clash with the schedule.")).toBeVisible();
      await expect(page.getByRole("link", { name: "Add to schedule" })).toHaveCount(0);
      await page.getByRole("button", { name: "Accept", exact: true }).click();
      await page.getByRole("link", { name: "Add to schedule" }).click();
      await expect(page).toHaveURL(/\/programmes\/new\?invitation=/);
      await expect(page.getByLabel("Programme title")).toHaveValue(accepted);
      await expect(page.getByLabel("Official start")).toHaveValue(`${FUTURE_DAY}T18:00`);
      await expect(page.getByLabel("Description")).toHaveValue(new RegExp(`Place: Public Library, Kollam\\nInvitation ref. LIB/${id}`));
      await page.getByRole("button", { name: "Create programme" }).click();
      await expect(page).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
      const programmeId = new URL(page.url()).pathname.split("/").pop()!;

      // The day report lists the change, with the Restricted marking.
      await page.goto(`/reports/day?date=${FUTURE_DAY}`);
      await expect(page.getByText(/RESTRICTED\. Prepared for /)).toBeVisible();
      const log = page.locator("section").filter({ has: page.getByRole("heading", { name: "Changes to this day" }) });
      await expect(log.getByText(`Created “${accepted}”`)).toBeVisible();

      await page.goto(acceptedUrl);
      await expect(page.getByText("On the schedule")).toBeVisible();
      await expect(page.getByRole("link", { name: accepted })).toHaveAttribute("href", `/programmes/${programmeId}`);
      // Once on the schedule the decision is fixed, and the invitation cannot be deleted.
      await expect(page.getByRole("button", { name: "Decline", exact: true })).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Delete invitation" })).toHaveCount(0);
      // The same invitation cannot be scheduled twice.
      await page.goto(`/programmes/new?invitation=${acceptedUrl.split("/").pop()}`);
      await expect(page.getByText("That invitation is not accepted, is already on the schedule or cannot be found.")).toBeVisible();

      // 5. The register lists them under the right filters.
      await page.goto(`/invitations?view=declined&q=${id}`);
      await expect(page.getByRole("link", { name: clashing })).toBeVisible();
      await page.goto(`/invitations?view=reply&q=${id}`);
      await expect(page.getByRole("link", { name: accepted })).toBeVisible();
      await expect(page.getByRole("link", { name: clashing })).toHaveCount(0);

      // 6. The executive sees the register but cannot add to it.
      const execCtx = await browser.newContext({ baseURL: BASE, storageState: authFile("executive") });
      const exec = await execCtx.newPage();
      await exec.goto(`/invitations?view=all&q=${id}`);
      await expect(exec.getByRole("link", { name: accepted })).toBeVisible();
      await expect(exec.getByRole("link", { name: "Add invitation" })).toHaveCount(0);
      await exec.goto(acceptedUrl);
      await expect(exec.getByRole("button", { name: "Mark acceptance as sent" })).toHaveCount(0);
      await exec.goto("/invitations/new");
      await expect(exec).toHaveURL(/denied=1/);
      await execCtx.close();

      // 7. Delete the declined one from the register.
      await page.goto(clashUrl);
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: "Delete invitation" }).click();
      await expect(page).toHaveURL(/\/invitations$/);
      expect((await db.query(`SELECT 1 FROM event_invitations WHERE "eventTitle" = $1`, [clashing])).rowCount).toBe(0);
    } finally {
      const progs = await db.query(`SELECT "programmeId" FROM event_invitations WHERE "eventTitle" LIKE $1 AND "programmeId" IS NOT NULL`, [`E2E % ${id}`]);
      await db.query(`DELETE FROM event_invitations WHERE "eventTitle" LIKE $1`, [`E2E % ${id}`]);
      for (const r of progs.rows) await db.query(`DELETE FROM programmes WHERE id = $1`, [r.programmeId]);
      await db.end();
    }
  });
});

test.describe("printable sheets", () => {
  test.use({ storageState: authFile("pa"), viewport: { width: 1440, height: 900 } });

  test("programme brief and day report carry the Restricted marking and the change log", async ({ page }) => {
    const db = new pg.Client({ connectionString: databaseUrl() });
    await db.connect();
    const { rows } = await db.query(`SELECT id FROM programmes WHERE title = 'Coastal safety review' ORDER BY "officialStart" DESC LIMIT 1`);
    await db.end();
    const programmeId = rows[0].id as string;

    await page.goto(`/programmes/${programmeId}`);
    await page.getByRole("link", { name: "Brief" }).click();
    await expect(page).toHaveURL(new RegExp(`/programmes/${programmeId}/brief$`));
    await expect(page.getByRole("heading", { level: 1, name: "Brief: Coastal safety review" })).toBeVisible();
    await expect(page.getByText(/RESTRICTED\. Prepared for .+ on /)).toBeVisible();
    for (const heading of ["At a glance", "Travel"]) await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.getByText(/Next: Fisheries harbour visit at 11:00/)).toBeVisible();

    // The watermark is only on paper.
    const mark = page.locator("[data-watermark]");
    await expect(mark).toBeHidden();
    await page.emulateMedia({ media: "print" });
    await expect(mark).toBeVisible();
    await expect(mark).toContainText("RESTRICTED ·");
    await page.emulateMedia({ media: "screen" });

    await page.goto("/reports/day");
    await expect(page.getByText(/RESTRICTED\. Prepared for /)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Changes to this day" })).toBeVisible();
  });

  test("the executive's brief has no change log", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, storageState: authFile("executive"), viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    const db = new pg.Client({ connectionString: databaseUrl() });
    await db.connect();
    const { rows } = await db.query(`SELECT id FROM programmes WHERE title = 'Coastal safety review' ORDER BY "officialStart" DESC LIMIT 1`);
    await db.end();
    await page.goto(`/programmes/${rows[0].id}/brief`);
    await expect(page.getByRole("heading", { name: "At a glance" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Latest changes" })).toHaveCount(0);
    await ctx.close();
  });
});
