import { expect, test } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Phase 6: the profile (DECISIONS 9) and the first setup page (DECISIONS 5). Reads only.

test("profile shows the member and two tabs; the setup page lists the steps", async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const [member] = await query<{ name: string }>("select name from member where id = 1");
  test.skip(!member, "no member in the test database");

  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: member.name })).toBeVisible();
  const tabs = page.getByRole("navigation", { name: "Period" });
  await expect(tabs.getByRole("link")).toHaveCount(2);
  await expect(tabs.getByRole("link", { name: "Term" })).toHaveAttribute("aria-current", "true");
  await tabs.getByRole("link").nth(1).click();
  await expect(page).toHaveURL(/tab=year/);
  await expect(tabs.getByRole("link").nth(1)).toHaveAttribute("aria-current", "true");
  await expect(page.getByRole("link", { name: "Edit" })).toBeVisible();

  await page.goto("/setup");
  const first = page.locator(".step-row").first();
  await expect(first).toContainText("Done");
  await expect(first.locator(".step-n")).toHaveText("✓");
  await expect(page.locator(".step-row")).toHaveCount(7);
  clean();
});

// The member's photo (REBUILD.md 14): a picture is kept and shown, a PDF is refused as a photo,
// and the photo is served only with a login.
test("the member's photo: added, a PDF refused, served only after sign-in", async ({ browser }) => {
  test.setTimeout(120_000);
  const [member] = await query<{ name: string }>("select name from member where id = 1");
  test.skip(!member, "no member in the test database");
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  const sheet = page.locator("dialog[open]");

  await page.goto("/profile");
  await page.getByRole("button", { name: /Add a photo|Change photo/ }).click();
  await sheet.locator("input[type=file]").setInputFiles({ name: "letter.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n") });
  await sheet.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(sheet.getByText("Use a photo (JPG or PNG).")).toBeVisible();

  await sheet.locator("input[type=file]").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: png });
  await sheet.getByRole("button", { name: "Upload", exact: true }).click();
  await expect(sheet.getByText("Photo saved.")).toBeVisible();
  await sheet.getByRole("button", { name: "Close" }).click();
  const img = page.locator("img.profile-photo");
  await expect(img).toBeVisible();
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => el.naturalWidth), { timeout: 10_000 }).toBeGreaterThan(0);
  const [m] = await query<{ photoType: string }>(`select "photoType" from member where id = 1`);
  expect(m.photoType).toBe("image/png");
  clean();

  const visitor = await browser.newPage();
  expect((await visitor.request.get("/api/member-photo")).status()).toBe(401);
  await visitor.close();
});
