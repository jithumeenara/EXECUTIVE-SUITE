import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { authFile } from "./helpers";

const BASE = process.env.E2E_BASE_URL!;

const PLAIN_PDF = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n",
);
const SCRIPT_PDF = Buffer.from("%PDF-1.4\n1 0 obj<</Type/Catalog/OpenAction<</S/JavaScript/JS(app.alert(1))>>>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n");

async function openProgramme(page: Page) {
  await page.goto("/programmes?view=all&q=Coastal");
  await page.getByRole("link", { name: /Coastal safety review/ }).first().click();
  await expect(page).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
  return new URL(page.url()).pathname;
}

async function attach(page: Page, file: { name: string; mimeType: string; buffer: Buffer }) {
  await page.getByLabel("Add a file").setInputFiles(file);
  await page.getByRole("button", { name: "Attach file" }).click();
}

test.describe("programme attachments", () => {
  test.use({ storageState: authFile("pa") });

  test("attach, open, refuse bad files, remove", async ({ page, browser }) => {
    test.setTimeout(120_000);
    const programmePath = await openProgramme(page);
    const card = page.locator("section").filter({ has: page.getByRole("heading", { name: "Attachments" }) });
    // Start clean (an earlier interrupted run may have left files behind).
    await expect(card.getByRole("button", { name: "Attach file" })).toBeVisible();
    page.on("dialog", (d) => d.accept());
    while ((await card.getByRole("button", { name: "Remove" }).count()) > 0) {
      const before = await card.getByRole("button", { name: "Remove" }).count();
      await card.getByRole("button", { name: "Remove" }).first().click();
      await expect(card.getByRole("button", { name: "Remove" })).toHaveCount(before - 1);
    }

    // A photo carrying GPS coordinates: it is accepted, and the stored copy has no metadata.
    const photo = await sharp({ create: { width: 64, height: 48, channels: 3, background: "#c00" } })
      .jpeg()
      .withExif({ IFD0: { Make: "E2E Camera" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "8/1 30/1 0/1" } })
      .toBuffer();
    expect((await sharp(photo).metadata()).exif).toBeTruthy();
    await attach(page, { name: "Invitation photo.jpg", mimeType: "image/jpeg", buffer: photo });
    await expect(page.getByText("Attached “Invitation photo.jpg”.")).toBeVisible();
    const photoLink = card.getByRole("link", { name: /Invitation photo\.jpg/ });
    const photoHref = (await photoLink.getAttribute("href"))!;
    const photoRes = await page.request.get(photoHref);
    expect(photoRes.status()).toBe(200);
    expect(photoRes.headers()["content-type"]).toBe("image/jpeg");
    expect(photoRes.headers()["x-content-type-options"]).toBe("nosniff");
    expect(photoRes.headers()["content-security-policy"]).toContain("sandbox");
    expect(photoRes.headers()["cache-control"]).toContain("no-store");
    const meta = await sharp(await photoRes.body()).metadata();
    expect(meta.exif).toBeUndefined();
    expect(meta.width).toBe(64);

    // A plain PDF is accepted and always downloads.
    await attach(page, { name: "Notice.pdf", mimeType: "application/pdf", buffer: PLAIN_PDF });
    await expect(page.getByText("Attached “Notice.pdf”.")).toBeVisible();
    const pdfHref = (await card.getByRole("link", { name: /Notice\.pdf/ }).getAttribute("href"))!;
    const pdfRes = await page.request.get(pdfHref);
    expect(pdfRes.headers()["content-disposition"]).toMatch(/^attachment;/);

    // Refused: a web page renamed to .pdf, a PDF with a script, and (in the browser) a file over 5 MB.
    await attach(page, { name: "letter.pdf", mimeType: "application/pdf", buffer: Buffer.from("<html><script>alert(1)</script></html>") });
    await expect(page.getByText("Only PDF, JPG, PNG or WebP files can be attached.").first()).toBeVisible();
    await attach(page, { name: "form.pdf", mimeType: "application/pdf", buffer: SCRIPT_PDF });
    await expect(page.getByText(/contains scripts or embedded files/).first()).toBeVisible();
    await page.getByLabel("Add a file").setInputFiles({ name: "huge.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(5 * 1024 * 1024 + 10, 0x25) });
    await expect(page.getByRole("alert").filter({ hasText: "larger than 5 MB" })).toBeVisible();
    await expect(card.getByRole("link", { name: /letter\.pdf|form\.pdf|huge\.pdf/ })).toHaveCount(0);

    // Not signed in: no file. Unknown id: 404. The executive of this programme: allowed.
    const anon = await browser.newContext({ baseURL: BASE, storageState: { cookies: [], origins: [] } });
    const anonRes = await anon.request.get(photoHref, { maxRedirects: 0 });
    expect([307, 401]).toContain(anonRes.status());
    await anon.close();
    expect((await page.request.get("/api/attachments/00000000-0000-7000-8000-000000000000")).status()).toBe(404);
    expect((await page.request.get("/api/attachments/not-a-uuid")).status()).toBe(404);
    const exec = await browser.newContext({ baseURL: BASE, storageState: authFile("executive") });
    expect((await exec.request.get(pdfHref)).status()).toBe(200);
    const execPage = await exec.newPage();
    await execPage.goto(programmePath);
    await expect(execPage.getByRole("link", { name: /Notice\.pdf/ })).toBeVisible();
    await expect(execPage.getByRole("button", { name: "Attach file" })).toHaveCount(0); // read-only for the executive
    await exec.close();

    // Remove both; the links stop working.
    for (const name of ["Invitation photo.jpg", "Notice.pdf"]) {
      await card.getByRole("listitem").filter({ hasText: name }).getByRole("button", { name: "Remove" }).click();
      await expect(card.getByRole("link", { name: new RegExp(name.replace(".", "\\.")) })).toHaveCount(0);
    }
    expect((await page.request.get(photoHref)).status()).toBe(404);
  });
});
