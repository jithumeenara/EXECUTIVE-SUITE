import { expect, test, type Page } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// REBUILD.md, Motion: pages slide in while the bars stay still, a tapped programme grows into its
// page, the green tick draws itself once; each under half a second, and nothing with "Reduce motion".

/** Every page-change and tick animation that starts from now on, by name. */
const watch = (page: Page) =>
  page.evaluate(() => {
    const seen = new Map<string, number>();
    (window as unknown as { seen: typeof seen }).seen = seen;
    const look = () => {
      for (const a of document.getAnimations()) {
        const effect = a.effect as KeyframeEffect | null;
        const name = (a as CSSAnimation).animationName ?? "";
        const on = effect?.target?.closest(".page-head, .main-nav") ? "bar" : "content";
        if (["page-in", "grow-in", "tick-draw"].includes(name)) seen.set(`${name} ${on}`, Number(effect?.getComputedTiming().endTime ?? 0));
      }
      requestAnimationFrame(look);
    };
    look();
  });
const seen = (page: Page) => page.evaluate(() => [...(window as unknown as { seen: Map<string, number> }).seen.entries()]);
const names = async (page: Page) => (await seen(page)).map(([k]) => k).join("\n");

async function programme(): Promise<string> {
  const [p] = await query<{ id: string }>(`SELECT "id" FROM "programmes" WHERE "invitation" IS NULL AND "status" = 'planned' AND "startsAt" < now() - interval '1 hour' AND "endsAt" < now() - interval '1 hour' ORDER BY "startsAt" DESC LIMIT 1`);
  if (p) return p.id;
  // A new test database has none that is over and not marked yet.
  return (await query<{ id: string }>(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), 'E2E Motion', now() - interval '3 hours', now() - interval '2 hours', now()) RETURNING "id"`))[0].id;
}

test("pages slide in, a programme grows, the tick draws once; the bars stay still", async ({ browser }) => {
  const page = await signedInPage(browser, "one");
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const clean = noConsoleErrors(page);
  await page.goto("/");
  await watch(page);
  await page.locator(".main-nav").getByRole("link", { name: "Fund" }).click();
  await expect(page).toHaveURL(/\/fund$/);
  await expect.poll(() => names(page)).toContain("page-in");

  await page.locator(".main-nav").getByRole("link", { name: "Programmes" }).click();
  await expect(page).toHaveURL(/\/programmes$/);
  const row = page.locator('.page-body a.tl-item[href^="/programmes/"]').filter({ visible: true }).first();
  await row.click();
  await expect(page.locator(".prog-title")).toBeVisible();
  await expect.poll(() => names(page)).toContain("grow-in");
  expect(await page.evaluate(() => document.documentElement.style.getPropertyValue("--tap-y"))).toMatch(/^\d+px$/);

  const all = await seen(page);
  for (const [name, ms] of all) expect(ms, name).toBeLessThan(500);
  expect(all.filter(([n]) => n.endsWith("bar"))).toEqual([]);

  const id = await programme();
  await page.goto(`/programmes/${id}`);
  await expect(page.locator(".prog-title")).toBeVisible();
  await watch(page);
  const mark = page.locator(".mark-btn.st-done");
  await mark.click();
  await expect(mark).toHaveAttribute("aria-pressed", "true");
  await expect.poll(() => names(page)).toContain("tick-draw");
  // Opened again: the tick simply stands there.
  await page.reload();
  await watch(page);
  await expect(mark).toHaveAttribute("aria-pressed", "true");
  await page.waitForTimeout(300);
  expect(await names(page)).not.toContain("tick-draw");
  await mark.click();
  // Taking a mark away asks first (DECISIONS 96).
  await page.getByRole("alertdialog", { name: "Take this mark away?" }).getByRole("button", { name: "OK" }).click();
  await expect(mark).toHaveAttribute("aria-pressed", "false");
  clean();
});

test("with Reduce motion nothing moves", async ({ browser }) => {
  const page = await signedInPage(browser, "one");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await watch(page);
  await page.locator(".main-nav").getByRole("link", { name: "Programmes" }).click();
  await expect(page).toHaveURL(/\/programmes$/);
  await page.locator('.page-body a.tl-item[href^="/programmes/"]').filter({ visible: true }).first().click();
  await expect(page.locator(".prog-title")).toBeVisible();
  await page.waitForTimeout(400);
  expect((await seen(page)).filter(([, ms]) => ms > 0)).toEqual([]);
  for (const path of ["/", "/profile", "/fund"]) {
    await page.goto(path);
    await expect(page.locator(".page-body")).toBeVisible();
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running").length), path).toBe(0);
  }
});

test("a removed or made-up page says so in the person's language, with a way back", async ({ browser }) => {
  const page = await signedInPage(browser, "one");
  await page.context().addCookies([{ name: "es-lang", value: "ml", url: process.env.E2E_BASE_URL ?? "http://localhost:3200" }]);
  for (const path of ["/programmes/00000000-0000-4000-8000-000000000000", "/fund/work/00000000-0000-4000-8000-000000000000"]) {
    await page.goto(path);
    await expect(page.getByText("ഈ പേജ് കണ്ടില്ല")).toBeVisible();
    await expect(page.getByText("This page could not be found")).toHaveCount(0);
  }
  await page.getByRole("link", { name: "ഇന്നത്തെ പേജിലേക്ക്" }).click();
  await expect(page).toHaveURL(/\/$/);
  await page.goto("/no-such-page");
  await expect(page.getByText("Page not found.")).toBeVisible();
});
