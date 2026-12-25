import { randomBytes } from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import sharp from "sharp";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Phase 7: uploading a photo from a phone. A touch screen at 390x844 and at 390x420 (a keyboard
// open): the sheet's buttons and file field are 44 px or more and can be reached, nothing scrolls
// sideways, the file field offers no forced camera, and a photo over 5 MB is shrunk and saved.

async function phoneSheet(page: Page) {
  await page.goto("/profile");
  await page.getByRole("button", { name: /Add a photo|Change photo/ }).tap();
  const sheet = page.locator("dialog[open]");
  await expect(sheet).toBeVisible();
  return sheet;
}

async function checkReachable(page: Page) {
  const sheet = page.locator("dialog[open]");
  const file = sheet.locator("input[type=file]");
  await expect(file).toHaveAttribute("accept", /image\//);
  expect(await file.getAttribute("capture")).toBeNull();
  expect(await file.evaluate((el) => parseFloat(getComputedStyle(el).fontSize))).toBeGreaterThanOrEqual(16);
  // The file field itself is hidden from sight; the box that is tapped opens the phone's chooser.
  const box = sheet.locator(".fp-zone");
  await expect(box).toBeVisible();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), box.tap()]);
  expect(await chooser.element().evaluate((el) => (el as HTMLElement).id)).toBe("file");
  expect(await file.getAttribute("capture")).toBeNull();
  const boxes = await sheet.locator("button").all();
  expect(boxes.length).toBeGreaterThanOrEqual(3);
  for (const el of boxes) {
    await el.scrollIntoViewIfNeeded();
    const b = await el.boundingBox();
    expect(b, "has a box").not.toBeNull();
    expect(b!.height).toBeGreaterThanOrEqual(44);
    const view = page.viewportSize()!;
    expect(b!.y).toBeGreaterThanOrEqual(0);
    expect(b!.y + b!.height).toBeLessThanOrEqual(view.height + 1);
    expect(b!.x).toBeGreaterThanOrEqual(0);
    expect(b!.x + b!.width).toBeLessThanOrEqual(view.width + 1);
  }
  // No sideways scroll on the page or in the sheet.
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(await sheet.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
}

test("the photo sheet works by touch on a phone, also with little height", async ({ browser }) => {
  test.setTimeout(180_000);
  const [member] = await query<{ name: string }>("select name from member where id = 1");
  test.skip(!member, "no member in the test database");
  const signed = await signedInPage(browser, "one");
  const state = await signed.context().storageState();
  await signed.context().close();

  for (const size of [{ width: 390, height: 844 }, { width: 390, height: 420 }]) {
    const ctx = await browser.newContext({ storageState: state, viewport: size, hasTouch: true, isMobile: true });
    const page = await ctx.newPage();
    const clean = noConsoleErrors(page);
    await phoneSheet(page);
    await checkReachable(page);
    // The sheet closes by tap on its own button.
    await page.locator("dialog[open]").getByRole("button", { name: "Close" }).tap();
    await expect(page.locator("dialog[open]")).toHaveCount(0);
    clean();
    await ctx.close();
  }
});

test("a phone photo over 5 MB is shrunk in the browser and saved", async ({ browser }) => {
  test.setTimeout(240_000);
  const [member] = await query<{ name: string }>("select name from member where id = 1");
  test.skip(!member, "no member in the test database");
  const signed = await signedInPage(browser, "one");
  const state = await signed.context().storageState();
  await signed.context().close();

  // Noise does not compress: a 4000x3000 picture at top quality is far over 5 MB.
  const width = 4000;
  const height = 3000;
  const big = await sharp(randomBytes(width * height * 3), { raw: { width, height, channels: 3 } }).jpeg({ quality: 100 }).toBuffer();
  expect(big.length).toBeGreaterThan(5 * 1024 * 1024);

  const ctx = await browser.newContext({ storageState: state, viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  const clean = noConsoleErrors(page);
  const sheet = await phoneSheet(page);
  await sheet.locator("input[type=file]").setInputFiles({ name: "IMG_0001.jpg", mimeType: "image/jpeg", buffer: big });
  await sheet.getByRole("button", { name: "Upload", exact: true }).tap();
  await expect(sheet.getByText("Photo saved.")).toBeVisible({ timeout: 60_000 });
  await sheet.getByRole("button", { name: "Close" }).tap();
  const img = page.locator("img.profile-photo");
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth), { timeout: 15_000 }).toBeGreaterThan(0);
  const [m] = await query<{ photoType: string }>(`select "photoType" from member where id = 1`);
  expect(m.photoType).toBe("image/jpeg");
  clean();
  await ctx.close();
});
