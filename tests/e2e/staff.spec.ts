import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import sharp from "sharp";
import { authFile } from "./helpers";

const BASE = process.env.E2E_BASE_URL!;
const PA_PHONE = "+91 98950 11122";

function databaseUrl(): string {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const line = readFileSync(join(process.cwd(), ".env"), "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith("DATABASE_URL="));
  if (!line) throw new Error("DATABASE_URL is not set");
  return line.slice("DATABASE_URL=".length).replace(/^["']|["']$/g, "");
}

/** The photo URL of the signed-in user, from the navigation avatar. */
async function ownPhotoUrl(page: Page) {
  const img = page.locator('aside img[src^="/api/users/"]').first();
  await expect(img).toBeVisible();
  return (await img.getAttribute("src"))!;
}

async function removeOwnPhoto(page: Page) {
  await page.goto("/settings/profile");
  await expect(page.getByRole("button", { name: "Save photo" })).toBeVisible(); // the profile card has loaded
  const remove = page.getByRole("button", { name: "Remove photo" });
  if ((await remove.count()) > 0) {
    page.once("dialog", (d) => d.accept());
    await remove.click();
    await expect(page.getByRole("button", { name: "Remove photo" })).toHaveCount(0);
  }
}

test.describe("staff phone and photo", () => {
  test.use({ storageState: authFile("pa"), viewport: { width: 1440, height: 900 } });

  test("own photo is cleaned and access-checked, phone is encrypted and reaches the executive", async ({ page, browser }) => {
    test.setTimeout(150_000);
    const db = new pg.Client({ connectionString: databaseUrl() });
    await db.connect();
    const admin = await browser.newContext({ baseURL: BASE, storageState: authFile("admin"), viewport: { width: 1440, height: 900 } });
    const ap = await admin.newPage();
    try {
      await removeOwnPhoto(page);

      // Not an image: refused.
      await page.getByLabel("Add a photo").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: Buffer.from("not really a photo") });
      await page.getByRole("button", { name: "Save photo" }).click();
      await expect(page.getByText("Choose a JPG, PNG or WebP photo.").first()).toBeVisible();

      // A tall photo with GPS data: stored as a 512 × 512 JPEG without metadata.
      const photo = await sharp({ create: { width: 600, height: 900, channels: 3, background: "#2a6" } })
        .jpeg()
        .withExif({ IFD0: { Make: "E2E Camera" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "8/1 30/1 0/1" } })
        .toBuffer();
      await page.getByLabel("Add a photo").setInputFiles({ name: "me.jpg", mimeType: "image/jpeg", buffer: photo });
      await page.getByRole("button", { name: "Save photo" }).click();
      await expect(page.getByText("Photo saved.")).toBeVisible();
      await page.reload();
      const photoUrl = await ownPhotoUrl(page);
      const res = await page.request.get(photoUrl);
      expect(res.status()).toBe(200);
      expect(res.headers()["content-type"]).toBe("image/jpeg");
      expect(res.headers()["content-security-policy"]).toContain("sandbox");
      expect(res.headers()["x-content-type-options"]).toBe("nosniff");
      const meta = await sharp(await res.body()).metadata();
      expect([meta.width, meta.height]).toEqual([512, 512]);
      expect(meta.exif).toBeUndefined();

      // Phone: saved encrypted, never in the audit log.
      await page.getByLabel("Phone").fill(PA_PHONE);
      await page.getByRole("button", { name: "Save profile" }).click();
      await expect(page.getByText("Profile saved.")).toBeVisible();
      const { rows } = await db.query(`SELECT p.* FROM staff_profiles p JOIN "user" u ON u.id = p."userId" WHERE u.email = 'pa@demo.local'`);
      expect(rows).toHaveLength(1);
      expect(JSON.stringify(rows[0])).not.toContain("11122");
      const { rows: audits } = await db.query(`SELECT summary, data FROM audit_logs WHERE action = 'user.profile' ORDER BY "createdAt" DESC LIMIT 1`);
      expect(JSON.stringify(audits[0])).not.toContain("11122");

      // The executive this PA works for sees the photo and can call.
      const exec = await browser.newContext({ baseURL: BASE, storageState: authFile("executive") });
      const ep = await exec.newPage();
      await ep.goto("/programmes?view=all&q=Coastal");
      await ep.getByRole("link", { name: /Coastal safety review/ }).first().click();
      await expect(ep).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
      await expect(ep.getByRole("link", { name: "Call Anu (PA)" })).toHaveAttribute("href", "tel:+919895011122");
      expect((await ep.request.get(photoUrl)).status()).toBe(200);
      await exec.close();

      // Anonymous: refused. Unknown person: 404.
      const anon = await browser.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } });
      expect([401, 307]).toContain((await anon.request.get(photoUrl, { maxRedirects: 0 })).status());
      await anon.close();
      expect((await page.request.get("/api/users/no-such-user/photo")).status()).toBe(404);

      // The Admin (Lead PA) sets their own photo; a PA who shares no executive with them cannot load it.
      await removeOwnPhoto(ap);
      await ap.getByLabel("Add a photo").setInputFiles({ name: "lead.png", mimeType: "image/png", buffer: await sharp({ create: { width: 80, height: 80, channels: 3, background: "#36c" } }).png().toBuffer() });
      await ap.getByRole("button", { name: "Save photo" }).click();
      await expect(ap.getByText("Photo saved.")).toBeVisible();
      await ap.reload();
      const adminPhoto = await ownPhotoUrl(ap);
      expect((await page.request.get(adminPhoto)).status()).toBe(404);

      // The Admin edits the PA's phone from Users; the audit names the person, not the number.
      await ap.goto("/settings/users");
      await ap.getByRole("link", { name: /Anu \(PA\)/ }).click();
      const contact = ap.locator("section").filter({ has: ap.getByRole("heading", { name: "Photo and phone" }) });
      await expect(contact.getByLabel("Phone")).toHaveValue(PA_PHONE);
      await contact.getByLabel("Phone").fill("");
      await contact.getByRole("button", { name: "Save phone" }).click();
      await expect(contact.getByText("Phone saved.")).toBeVisible();
      const { rows: phoneAudit } = await db.query(`SELECT summary FROM audit_logs WHERE action = 'user.phone' ORDER BY "createdAt" DESC LIMIT 1`);
      expect(phoneAudit[0].summary).toBe("Removed the phone number of Anu (PA)");
    } finally {
      await removeOwnPhoto(page);
      await removeOwnPhoto(ap);
      await admin.close();
      await db.end();
    }
  });
});
