import { expect, test } from "@playwright/test";
import { noConsoleErrors } from "./helpers";

// "Install as an app" on a phone (owner, 30 Dec 2026).
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1";
const phone = { viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true };

test("the icons a phone needs are there without a sign-in", async ({ request }) => {
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m).toMatchObject({ display: "standalone", start_url: "/" });
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(["192x192", "512x512", "512x512"]);
  for (const i of m.icons) {
    const r = await request.get(i.src, { maxRedirects: 0 });
    expect(r.status()).toBe(200);
    expect(r.headers()["content-type"]).toBe("image/png");
    expect((await r.body()).readUInt32BE(16)).toBe(Number(i.sizes.split("x")[0]));
  }
});

test("an iPhone is told how; Later is quiet", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ ...phone, userAgent: IPHONE, baseURL });
  const page = await context.newPage();
  const clean = noConsoleErrors(page);
  await page.goto("/login");
  expect(await page.locator('link[rel="apple-touch-icon"]').count()).toBe(1);
  const bar = page.getByRole("region", { name: "Install as an app" });
  await bar.getByRole("button", { name: "How?" }).click();
  const steps = page.getByRole("dialog", { name: "Install as an app" });
  await expect(steps).toContainText("Add to Home Screen");
  await steps.getByRole("button", { name: "OK" }).click();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await bar.getByRole("button", { name: "Later" }).click();
  await expect(bar).toHaveCount(0);
  await page.reload();
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect(bar).toHaveCount(0);
  clean();
  await context.close();
});

test("Android asks its own question once, at the tap", async ({ browser, baseURL }) => {
  const context = await browser.newContext({ ...phone, baseURL });
  const page = await context.newPage();
  await page.goto("/login");
  const bar = page.getByRole("region", { name: "Install as an app" });
  await expect(page.getByRole("heading").first()).toBeVisible();
  await expect(bar).toHaveCount(0);
  await page.evaluate(() => {
    const w = window as unknown as { asked: number };
    w.asked = 0;
    const e = Object.assign(new Event("beforeinstallprompt"), { prompt: async () => { w.asked += 1; await new Promise((r) => setTimeout(r, 300)); } });
    window.dispatchEvent(e);
  });
  await bar.getByRole("button", { name: "Install", exact: true }).dblclick();
  await expect(bar).toHaveCount(0);
  expect(await page.evaluate(() => (window as unknown as { asked: number }).asked)).toBe(1);
  await context.close();
});
