import { expect, test, type Browser, type Page } from "@playwright/test";
import { query, signedInPage } from "./helpers";

// Phase 12, permanent (REBUILD.md 18): every page on a phone of 360, 390 and 412 px, with touch, in
// both languages: no sideways scroll, nothing to tap under 44 px or hidden behind something else, no
// field under 16 px (the iPhone would zoom), no button text cut off, no console error.

const WIDTHS = [360, 390, 412] as const;
const GA = ["/settings/alerts", "/settings/history", "/settings/system", "/settings/privacy", "/settings/security"];

async function paths(): Promise<string[]> {
  const id = async (sql: string) => (await query<{ id: string }>(sql))[0]?.id;
  const [programme, invitation, work, fund, category, officer, person, vehicle, stage] = await Promise.all([
    id(`SELECT g."id" FROM "programmes" g LEFT JOIN "trips" t ON t."programmeId" = g."id" WHERE g."invitation" IS NULL ORDER BY (t."id" IS NULL), g."startsAt" DESC LIMIT 1`),
    id(`SELECT "id" FROM "programmes" WHERE "invitation" = 'open' ORDER BY "startsAt" DESC LIMIT 1`),
    id(`SELECT "id" FROM "works" WHERE "removedAt" IS NULL ORDER BY "createdAt" DESC LIMIT 1`),
    id(`SELECT "id" FROM "funds" ORDER BY "active" DESC LIMIT 1`),
    id(`SELECT "id" FROM "fund_categories" LIMIT 1`),
    id(`SELECT "id" FROM "officers" LIMIT 1`),
    id(`SELECT "id" FROM "people" LIMIT 1`),
    id(`SELECT "id" FROM "vehicles" LIMIT 1`),
    id(`SELECT "id" FROM "work_stages" WHERE "removedAt" IS NULL LIMIT 1`),
  ]);
  const today = new Date(Date.now() + 5.5 * 3_600_000).toISOString().slice(0, 10);
  return [
    "/", "/?tab=answers", "/calendar", `/calendar/${today}`, "/programmes", "/programmes?f=invitations", "/programmes/new", "/programmes/link", "/fund", "/fund/work/new", "/map", "/more", "/settings/bases/new?kind=office", "/profile", "/profile/me", "/todo", "/setup", "/settings/bases",
    "/reports", "/reports?r=day", "/reports?r=programmes", "/reports?r=funds", "/reports?r=answers",
    "/settings", "/settings/member", "/settings/election", "/settings/funds", "/settings/funds/new", "/settings/stages", "/settings/stages/new", "/settings/officers", "/settings/officers/new", "/settings/people", "/settings/people/new", "/settings/telegram", "/settings/password", "/settings/security",
    ...(programme ? [`/programmes/${programme}`, `/programmes/${programme}/edit`, `/programmes/${programme}/trip`] : []),
    ...(invitation ? [`/programmes/${invitation}`] : []),
    ...(work ? [`/fund/work/${work}`, `/fund/work/${work}/edit`] : []),
    ...(fund ? [`/settings/funds/${fund}`, `/settings/funds/${fund}/categories`, `/settings/funds/${fund}/earlier`] : []),
    ...(category ? [`/fund/category/${category}`] : []),
    ...(officer ? [`/settings/officers/${officer}`] : []),
    ...(person ? [`/settings/people/${person}`] : []),
    ...(vehicle ? [`/settings/people/vehicle/${vehicle}`] : []),
    ...(stage ? [`/settings/stages/${stage}`] : []),
  ];
}

/** What is wrong with the page as it stands, in words. */
const faults = (page: Page, width: number) =>
  page.evaluate(async (width) => {
    const out: string[] = [];
    // Folded parts too.
    for (const d of document.querySelectorAll("main details")) (d as HTMLDetailsElement).open = true;
    const say = (e: Element) => `<${e.tagName.toLowerCase()}${e.className && typeof e.className === "string" ? "." + e.className.trim().split(/\s+/).join(".") : ""}> ${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 40)}`;
    // Not innerWidth: a phone browser zooms out until a page that is too wide fits.
    if (document.documentElement.scrollWidth > width) {
      const wide = [...document.querySelectorAll("body *")].find((e) => e.getBoundingClientRect().right > width + 1 && !e.closest(".chips, .day-strip, [data-scroll-x]"));
      out.push(`sideways: ${document.documentElement.scrollWidth}px ${wide ? say(wide) : ""}`);
    }
    const seen = (e: Element) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && r.height > 0 && e.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && !e.closest("nextjs-portal, [inert], [hidden]");
    };
    for (const e of document.querySelectorAll("a[href], button, summary, select, textarea, input:not([type=hidden])")) {
      if (!seen(e) || e.matches(".sr-only, .skip-link")) continue;
      const box = e.matches("input[type=radio], input[type=checkbox]") ? (e.closest("label") ?? e) : e;
      const r = box.getBoundingClientRect();
      // A link inside a sentence is text, not a button.
      const inText = e.tagName === "A" && getComputedStyle(e).display === "inline" && !!e.closest("p, li small, small");
      if (!inText && (r.height < 43.5 || r.width < 43.5)) out.push(`small ${Math.round(r.width)}×${Math.round(r.height)}: ${say(box)}`);
      if (e.matches("input:not([type=radio]):not([type=checkbox]):not([type=file]), select, textarea") && parseFloat(getComputedStyle(e).fontSize) < 16) out.push(`field text under 16 px: ${say(e)}`);
      if (e.matches("button, a.btn-big") && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible") out.push(`cut off: ${say(e)}`);
      if ((e as HTMLButtonElement).disabled) continue;
      box.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      const c = box.getBoundingClientRect();
      const top = document.elementFromPoint(c.left + c.width / 2, c.top + c.height / 2);
      if (top && !box.contains(top) && !top.contains(box) && !top.closest("nextjs-portal")) out.push(`covered: ${say(box)} by ${say(top)}`);
    }
    return [...new Set(out)];
  }, width);

async function phone(browser: Browser, who: "one" | "ga", width: number, lang: "en" | "ml") {
  const first = await signedInPage(browser, who);
  const storageState = await first.context().storageState();
  await first.context().close();
  const ctx = await browser.newContext({ viewport: { width, height: 780 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2, reducedMotion: "reduce", storageState });
  await ctx.addCookies([{ name: "es-lang", value: lang, url: process.env.E2E_BASE_URL ?? "http://localhost:3200" }]);
  return ctx.newPage();
}

for (const width of WIDTHS)
  test(`every page on a phone of ${width} px`, async ({ browser }) => {
    test.setTimeout(900_000);
    const lang = width === 390 ? "en" : "ml";
    const bad: Record<string, string[]> = {};
    const all = await paths();
    for (const who of ["one", "ga"] as const) {
      const page = await phone(browser, who, width, lang);
      const errors: string[] = [];
      page.on("console", (m) => m.type() === "error" && errors.push(m.text().slice(0, 160)));
      for (const path of who === "one" ? all : GA) {
        errors.length = 0;
        await page.goto(path);
        await expect(page.locator("main h1").first()).toBeVisible();
        await expect(page.getByText(/Page not found|ഈ പേജ് കണ്ടില്ല/), path).toHaveCount(0);
        await page.waitForLoadState("networkidle");
        const f = [...(await faults(page, width)), ...errors.map((e) => `console: ${e}`)];
        if (f.length) bad[`${who} ${path.replace(/[0-9a-f]{8}-[0-9a-f-]{27}/, "<id>")}`] = f;
      }
      await page.context().close();
    }
    expect(bad).toEqual({});
  });
