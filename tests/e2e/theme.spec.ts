import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { authFile } from "./helpers";

// Light, dark or the device's own setting, chosen in Settings for this browser only.
const theme = (page: Page) => page.evaluate(() => document.documentElement.dataset.theme);
const background = (page: Page) => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
const DARK = "rgb(16, 19, 24)";
const LIGHT = "rgb(246, 247, 249)";

test.describe("theme", () => {
  test.use({ storageState: authFile("pa") });

  test("System, Light and Dark: changes at once and stays after a reload", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/settings");
    const group = page.getByRole("group", { name: "Theme" });
    await expect(group.getByRole("button", { name: "System" })).toHaveAttribute("aria-pressed", "true");
    expect(await background(page)).toBe(LIGHT);

    await group.getByRole("button", { name: "Dark" }).click();
    await expect(group.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
    expect(await background(page)).toBe(DARK);
    await page.reload();
    expect(await theme(page)).toBe("dark");
    await expect(group.getByRole("button", { name: "Dark" })).toHaveAttribute("aria-pressed", "true");
    await page.goto("/calendar");
    expect(await background(page)).toBe(DARK);

    // Light wins over a dark device; System follows the device, also while the page is open.
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/settings");
    await group.getByRole("button", { name: "Light" }).click();
    expect(await background(page)).toBe(LIGHT);
    await group.getByRole("button", { name: "System" }).click();
    await expect.poll(() => background(page)).toBe(DARK);
    await page.emulateMedia({ colorScheme: "light" });
    await expect.poll(() => background(page)).toBe(LIGHT);
  });

  test("dark before the first paint, and paper stays light", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    // What the page looked like when <body> first appeared, before React ran.
    await page.addInitScript(() => {
      new MutationObserver((_, o) => {
        if (!document.body) return;
        (window as unknown as { first?: string }).first = document.documentElement.dataset.theme;
        o.disconnect();
      }).observe(document, { childList: true, subtree: true });
    });
    await page.goto("/reports/day");
    expect(await page.evaluate(() => (window as unknown as { first?: string }).first)).toBe("dark");
    await page.emulateMedia({ colorScheme: "dark", media: "print" });
    expect(await background(page)).toBe(LIGHT);
  });

  test("a browser that refuses to store still changes for this visit", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "light" });
    await page.addInitScript(() => {
      Storage.prototype.setItem = () => {
        throw new DOMException("full", "QuotaExceededError");
      };
    });
    await page.goto("/settings");
    const dark = page.getByRole("group", { name: "Theme" }).getByRole("button", { name: "Dark" });
    await dark.click();
    await expect(dark).toHaveAttribute("aria-pressed", "true");
    expect(await background(page)).toBe(DARK);
  });

  test("the offline page is dark on screen and light on paper", async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await page.goto("/offline.html");
    expect(await background(page)).toBe(DARK);
    await page.emulateMedia({ colorScheme: "dark", media: "print" });
    expect(await background(page)).toBe(LIGHT);
  });

  for (const width of [390, 1280]) {
    test(`dark pages are readable at ${width}px`, async ({ page }) => {
      test.setTimeout(240_000);
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text()));
      page.on("pageerror", (e) => errors.push(String(e)));
      await page.setViewportSize({ width, height: 844 });
      await page.emulateMedia({ colorScheme: "dark" });
      for (const path of ["/", "/calendar?view=month", "/calendar?view=week", "/calendar?view=day", "/programmes", "/programmes/new", "/travel", "/tasks", "/finance", "/invitations", "/venues", "/reports", "/notifications", "/settings", "/settings/security"]) {
        await page.goto(path);
        await page.locator("main h1").first().waitFor();
        await page.waitForLoadState("networkidle");
        const { violations } = await new AxeBuilder({ page }).include("main").withRules(["color-contrast"]).analyze();
        expect(violations.flatMap((v) => v.nodes.map((n) => `${path}: ${n.target} ${n.failureSummary}`))).toEqual([]);
      }
      expect(errors).toEqual([]);
    });
  }
});

test("the sign-in page follows the theme too", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.goto("/login");
  await expect(page.locator("h1")).toBeVisible();
  expect(await background(page)).toBe(DARK);
  const { violations } = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
  expect(violations).toEqual([]);
});
