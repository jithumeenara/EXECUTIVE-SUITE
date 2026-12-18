import { expect, test } from "@playwright/test";
import { authFile } from "./helpers";

// The full programme form: what is always needed is open, the rest is one row each, in both languages.
const DAY = "2027-07-21";
const FREE_DAY = "2027-07-22";

test.describe("the full programme form", () => {
  test.use({ storageState: authFile("pa"), viewport: { width: 360, height: 800 } });

  test("folded rows say what is in them, are sent while closed, and open when refused", async ({ page }) => {
    const title = `E2E Form ${Date.now()}`;
    await page.goto(`/programmes/new?date=${DAY}`);
    const people = page.locator("details:visible", { has: page.locator("summary", { hasText: "People to contact" }) });
    const notes = page.locator("details:visible", { has: page.locator("summary", { hasText: "Description and notes" }) });
    await expect(page.getByLabel("Internal notes")).toBeHidden();
    await expect(page.getByLabel("Phone")).toBeHidden();

    await page.getByLabel("Programme title").fill(title);
    await people.locator("summary").click();
    await page.getByLabel("Phone").fill("94470 00003");
    await people.locator("summary").click();
    await expect(people.locator("summary")).toContainText("94470 00003");
    await notes.locator("summary").click();
    await page.getByLabel("Internal notes").fill("Lamp lighting at 10:15");
    await notes.locator("summary").click();
    await expect(notes.locator("summary")).toContainText("Lamp lighting at 10:15");

    // A phone without a name is refused: the closed row opens to show where.
    await page.getByRole("button", { name: "Create programme" }).click();
    await expect(page.getByText("Give the contact's name.")).toBeVisible();
    await page.getByLabel("Name", { exact: true }).fill("K. Menon");
    await people.locator("summary").click();
    await page.getByRole("button", { name: "Create programme" }).click();
    await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
    await expect(page.getByRole("link", { name: "Call K. Menon" })).toHaveAttribute("href", "tel:9447000003");
    // The form page stays in the page, hidden, for the way back (Cache Components): only the shown one counts.
    await expect(page.getByText("Lamp lighting at 10:15").filter({ visible: true })).toBeVisible();

    // The edit form says what is there without opening it.
    await page.getByRole("link", { name: "Edit" }).click();
    await expect(people.locator("summary")).toContainText("K. Menon");
    await expect(notes.locator("summary")).toContainText("Lamp lighting at 10:15");
    await page.getByRole("link", { name: "Cancel" }).click();
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Delete programme" }).click();
    await expect(page).toHaveURL(/\/programmes$/);
  });

  test("in Malayalam: the form, its refusals and the check of the day", async ({ page, context, baseURL }) => {
    await context.addCookies([{ name: "es-lang", value: "ml", url: baseURL! }]);
    await page.goto("/programmes/new");
    await expect(page.getByRole("heading", { level: 1, name: "പുതിയ പരിപാടി" })).toBeVisible();
    await page.getByRole("button", { name: "പരിപാടി ചേർക്കുക" }).click();
    await expect(page.getByText("പരിപാടിയുടെ പേര് എഴുതുക.")).toBeVisible();
    await expect(page.getByText("ചുവപ്പിൽ കാണുന്നവ ശരിയാക്കുക.")).toBeVisible();
    await page.getByLabel("തുടങ്ങുന്ന സമയം").fill(`${FREE_DAY}T10:00`);
    await page.getByLabel("തീരുന്ന സമയം").fill(`${FREE_DAY}T09:00`);
    await page.getByRole("button", { name: "പരിപാടി ചേർക്കുക" }).click();
    await expect(page.getByText("തീരുന്ന സമയം തുടങ്ങുന്നതിനു ശേഷമാകണം.")).toBeVisible();
    await page.getByLabel("തീരുന്ന സമയം").fill(`${FREE_DAY}T11:00`);
    await expect(page.getByRole("region", { name: "ഈ ദിവസത്തെ പരിശോധന" }).getByText("ആ ദിവസം വേറെ പരിപാടികളില്ല.")).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);
  });
});
