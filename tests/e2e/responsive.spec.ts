import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { WIDTHS, authFile } from "./helpers";

// Every main page at phone, tablet portrait, tablet landscape and desktop widths:
// no sideways scrolling, no serious accessibility problems, and a screenshot for review.
// PA pages, plus the administration pages as the Global Administrator.
const PAGES: { path: string; role: "pa" | "superadmin" }[] = [
  ...[
    "/",
    "/calendar",
    "/calendar?view=week",
    "/calendar?view=day",
    "/programmes",
    "/travel",
    "/travel/pickups?range=week",
    "/tasks",
    "/finance",
    "/reports",
    "/reports/day",
    "/venues",
    "/venues/new",
    "/invitations",
    "/invitations/new",
    "/settings",
    "/settings/profile",
    "/settings/security",
    "/settings/telegram",
    "/more",
  ].map((path) => ({ path, role: "pa" as const })),
  ...["/settings/system", "/settings/users", "/settings/audit", "/settings/staff", "/settings/staff/new"].map((path) => ({
    path,
    role: "superadmin" as const,
  })),
];

for (const size of WIDTHS) {
  test.describe(size.name, () => {
    test.use({ viewport: { width: size.width, height: size.height } });

    for (const { path, role } of PAGES) {
      test.describe(role, () => {
        test.use({ storageState: authFile(role) });
        test(`${path} fits and is accessible`, async ({ page }) => {
          await page.goto(path);
          await expect(page.locator("main h1").first()).toBeVisible();
          await page.waitForLoadState("networkidle");

          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - window.innerWidth,
          );
          expect(overflow, "page must not scroll sideways").toBeLessThanOrEqual(
            1,
          );

          const results = await new AxeBuilder({ page })
            .withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"])
            .analyze();
          const serious = results.violations.filter(
            (v) => v.impact === "serious" || v.impact === "critical",
          );
          expect(
            serious.map(
              (v) =>
                `${v.id}: ${v.nodes
                  .map((n) => n.target.join(" "))
                  .slice(0, 3)
                  .join(", ")}`,
            ),
          ).toEqual([]);

          const name =
            path === "/" ? "dashboard" : path.slice(1).replace(/[^a-z0-9]+/gi, "-");
          await page.screenshot({
            path: `test-results/screens/${size.name}/${name}.png`,
            fullPage: true,
          });
        });
      });
    }
  });
}
