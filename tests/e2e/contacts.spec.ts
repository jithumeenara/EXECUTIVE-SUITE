import { expect, test } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

const BASE = process.env.E2E_BASE_URL!;
const PLAIN_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);

test.describe("people to contact", () => {
  test("the seeded programme shows Call and WhatsApp buttons to the PA and the executive", async ({ browser }) => {
    for (const role of ["pa", "executive"] as const) {
      const ctx = await browser.newContext({ baseURL: BASE, storageState: authFile(role) });
      const page = await ctx.newPage();
      await page.goto("/programmes?view=all&q=Fisheries");
      await page.getByRole("link", { name: /Fisheries harbour visit/ }).first().click();
      await expect(page).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
      await expect(page.getByText("Harbour Engineer (demo)")).toBeVisible();
      await expect(page.getByRole("link", { name: "Call Harbour Engineer (demo)" })).toHaveAttribute("href", "tel:+919000000011");
      await expect(page.getByRole("link", { name: "WhatsApp Harbour Engineer (demo)" })).toHaveAttribute("href", "https://wa.me/919000000011");
      // A landline: Call, but no WhatsApp.
      await expect(page.getByRole("link", { name: "Call Gate reception" })).toHaveAttribute("href", "tel:04742000011");
      await expect(page.getByRole("link", { name: "WhatsApp Gate reception" })).toHaveCount(0);
      await ctx.close();
    }
  });

  test("a PA adds contacts and a notice with a new programme, then edits the contacts", async ({ browser }) => {
    test.setTimeout(90_000);
    const ctx = await browser.newContext({ baseURL: BASE, storageState: authFile("pa") });
    const page = await ctx.newPage();
    const title = `E2E Contacts ${Date.now()}`;
    let programmeUrl: string | null = null;
    try {
      await page.goto("/programmes/new");
      await page.getByLabel("Programme title").fill(title);
      await page.getByLabel("Official start").fill("2027-03-15T10:00");
      await page.getByLabel("Official end").fill("2027-03-15T11:00");
      await page.getByLabel("Status").selectOption("DRAFT");
      const first = page.getByRole("group", { name: "Contact 1" });
      await page.locator("summary", { hasText: "People to contact" }).click();
      // A phone without a name is refused, and nothing is saved.
      await first.getByLabel("Phone").fill("+91 94470 00001");
      await page.getByRole("button", { name: "Create programme" }).click();
      await expect(page.getByText("Give the contact's name.")).toBeVisible();
      await expect(page).toHaveURL(/\/programmes\/new/);

      await first.getByLabel(/^Name/).fill("K. Menon");
      await first.getByLabel("Role").fill("Organiser");
      await page.getByRole("button", { name: "Add another contact" }).click();
      const second = page.getByRole("group", { name: "Contact 2" });
      await second.getByLabel(/^Name/).fill("Hall reception");
      await second.getByLabel("Phone").fill("0471 2300000");
      await page.getByLabel("Notice or letter (optional)").setInputFiles({ name: "notice.pdf", mimeType: "application/pdf", buffer: PLAIN_PDF });
      await page.getByRole("button", { name: "Create programme" }).click();
      await expect(page).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
      programmeUrl = new URL(page.url()).pathname;

      await expect(page.getByRole("link", { name: "Call K. Menon" })).toHaveAttribute("href", "tel:+919447000001");
      await expect(page.getByRole("link", { name: "Call Hall reception" })).toHaveAttribute("href", "tel:04712300000");
      await expect(page.getByRole("link", { name: /notice\.pdf/ })).toBeVisible();

      // The phone is sealed in the database, never stored as typed; the audit log has no phone.
      const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
      await db.connect();
      try {
        const id = programmeUrl.split("/").pop();
        const rows = (await db.query(`SELECT name, "phoneSealed" FROM programme_contacts WHERE "programmeId" = $1 ORDER BY position`, [id])).rows;
        expect(rows.map((r) => r.name)).toEqual(["K. Menon", "Hall reception"]);
        for (const r of rows) expect(r.phoneSealed).not.toMatch(/9447|2300000/);
        const audit = (await db.query(`SELECT summary, data::text AS data FROM audit_logs WHERE "entityId" = $1`, [id])).rows;
        expect(audit.length).toBeGreaterThan(0);
        for (const a of audit) expect(`${a.summary} ${a.data}`).not.toMatch(/9447|2300000/);
      } finally {
        await db.end();
      }

      // Edit: remove the first contact, change the other's phone.
      await page.goto(`${programmeUrl}/edit`);
      await page.locator("summary", { hasText: "People to contact" }).click();
      await page.getByRole("button", { name: "Remove contact 1" }).click();
      const only = page.getByRole("group", { name: "Contact 1" });
      await expect(only.getByLabel(/^Name/)).toHaveValue("Hall reception");
      await only.getByLabel("Phone").fill("94470 00002");
      await page.getByRole("button", { name: "Save changes" }).click();
      await expect(page).toHaveURL(new RegExp(`${programmeUrl}$`));
      await expect(page.getByRole("link", { name: "Call K. Menon" })).toHaveCount(0);
      await expect(page.getByRole("link", { name: "Call Hall reception" })).toHaveAttribute("href", "tel:9447000002");
      await expect(page.getByRole("link", { name: "WhatsApp Hall reception" })).toHaveAttribute("href", "https://wa.me/919447000002");
      // The audit log says who changed which contact, never the number.
      const db2 = new pg.Client({ connectionString: envValue("DATABASE_URL") });
      await db2.connect();
      try {
        const row = (await db2.query(`SELECT summary, data::text AS data FROM audit_logs WHERE "entityId" = $1 AND action = 'programme.update' ORDER BY "createdAt" DESC LIMIT 1`, [programmeUrl.split("/").pop()])).rows[0];
        expect(row.summary).toContain("removed K. Menon");
        expect(row.summary).toContain("Hall reception: phone changed");
        expect(`${row.summary} ${row.data}`).not.toMatch(/9447|2300000/);
      } finally {
        await db2.end();
      }
    } finally {
      if (programmeUrl) {
        await page.goto(programmeUrl);
        page.once("dialog", (d) => d.accept());
        await page.getByRole("button", { name: "Delete programme" }).click();
        await expect(page).toHaveURL(/\/programmes$/);
      }
      await ctx.close();
    }
  });

  test("a bad notice file stops the save, so no half-made programme is left", async ({ browser }) => {
    const ctx = await browser.newContext({ baseURL: BASE, storageState: authFile("pa") });
    const page = await ctx.newPage();
    const title = `E2E Bad notice ${Date.now()}`;
    await page.goto("/programmes/new");
    await page.getByLabel("Programme title").fill(title);
    await page.getByLabel("Official start").fill("2027-03-16T10:00");
    await page.getByLabel("Official end").fill("2027-03-16T11:00");
    await page.getByLabel("Status").selectOption("DRAFT");
    await page.getByLabel("Notice or letter (optional)").setInputFiles({ name: "notice.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html><script>alert(1)</script></html>") });
    await page.getByRole("button", { name: "Create programme" }).click();
    await expect(page.getByText("Only PDF, JPG, PNG or WebP files can be attached.").first()).toBeVisible();
    await expect(page).toHaveURL(/\/programmes\/new/);
    await page.goto(`/programmes?view=all&q=${encodeURIComponent(title)}`);
    await expect(page.getByRole("link", { name: new RegExp(title) })).toHaveCount(0);
    await ctx.close();
  });
});
