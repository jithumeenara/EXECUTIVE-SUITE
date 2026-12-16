import { expect, test, type Page } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// "Add programme" as a popup on the Schedule and on Today: what, where, when; it says at once
// whether the time fits. A far-off day, so the demo programmes are not in the way.
const run = Date.now();
const DAY = "2027-04-07";
const first = `E2E quick ${run}`;
const second = `E2E clash ${run}`;
const tomorrow = () => new Date(Date.now() + 330 * 60_000 + 86_400_000).toISOString().slice(0, 10);
const yesterday = () => new Date(Date.now() + 330 * 60_000 - 86_400_000).toISOString().slice(0, 10);

let db: pg.Client;
const rows = async (title: string) => (await db.query(`SELECT id, status::text, "officialStart"::text AS s, "officialEnd"::text AS e FROM programmes WHERE title = $1`, [title])).rows;

test.describe.serial("adding a programme from the popup", () => {
  test.use({ storageState: authFile("pa") });
  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM programmes WHERE title LIKE $1`, [`E2E % ${run}`]);
    await db.end();
  });
  const open = async (page: Page, url: string) => {
    await page.goto(url);
    await page.getByRole("button", { name: "Add programme" }).click();
    const popup = page.getByRole("dialog", { name: "Add to the schedule" });
    await expect(popup).toBeVisible();
    return popup;
  };

  test("a free day: green, added once by a double tap, and shown in the day", async ({ page }) => {
    const popup = await open(page, `/calendar?view=day&date=${DAY}`);
    await expect(popup.getByLabel(/^Day/)).toHaveValue(DAY);
    await expect(popup.getByText("The day is free.")).toBeVisible();
    await popup.getByLabel(/^Programme/).fill(first);
    await popup.getByLabel("Place", { exact: true }).selectOption({ label: "Varkala Municipal Hall (Thiruvananthapuram)" });
    await popup.getByText("1½ h").click();
    await expect(popup.getByText("The day is free.")).toBeVisible();
    await popup.getByRole("button", { name: "Add to schedule" }).evaluate((b: HTMLButtonElement) => (b.click(), b.click()));
    await expect(popup).toBeHidden();
    await expect(page.getByRole("main").getByRole("link", { name: first }).first()).toBeVisible();
    expect(await rows(first)).toEqual([expect.objectContaining({ status: "PLANNED", s: "2027-04-07 04:30:00", e: "2027-04-07 06:00:00" })]);
  });

  test("a clash: red, and only saved with a reason", async ({ page }) => {
    const popup = await open(page, `/calendar?view=day&date=${DAY}`);
    await popup.getByLabel(/^Programme/).fill(second);
    await popup.getByLabel("Starts at").fill("11:00");
    await expect(popup.getByText("It does not fit.")).toBeVisible();
    await expect(popup.getByRole("list", { name: "On that day" })).toContainText(first);
    await popup.getByRole("button", { name: "Add to schedule" }).click();
    await expect(popup.getByRole("alert").or(popup.getByText(/Tick “Add it anyway”/)).first()).toBeVisible();
    expect(await rows(second)).toHaveLength(0);
    await popup.getByLabel("Add it anyway").check();
    await popup.getByLabel("Reason").fill("The organisers fixed the time");
    await popup.getByRole("button", { name: "Add to schedule" }).click();
    await expect(popup).toBeHidden();
    expect(await rows(second)).toHaveLength(1);
  });

  test("the same programme sent twice at the same moment is added once", async ({ page, context }) => {
    const title = `E2E twice ${run}`;
    const other = await context.newPage();
    const popups = [];
    for (const p of [page, other]) {
      const popup = await open(p, "/calendar?view=day&date=2027-04-09");
      await popup.getByLabel(/^Programme/).fill(title);
      popups.push(popup);
    }
    await Promise.all(popups.map((popup) => popup.getByRole("button", { name: "Add to schedule" }).click()));
    for (const popup of popups) await expect(popup).toBeHidden();
    expect(await rows(title)).toHaveLength(1);
  });

  test("the same name and time with another length, or beside a draft, is not taken for a repeat", async ({ page }) => {
    const draft = `E2E draft ${run}`;
    await db.query(
      `INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") SELECT gen_random_uuid(), "executiveId", $1, "officialStart" + interval '5 days', "officialEnd" + interval '5 days', 'DRAFT', now() FROM programmes WHERE title = $2`,
      [draft, first],
    );
    for (const [title, day, length] of [[first, DAY, "3 h"], [draft, "2027-04-12", "1½ h"]]) {
      const popup = await open(page, `/calendar?view=day&date=${day}`);
      await popup.getByLabel(/^Programme/).fill(title);
      await popup.getByText(length).click();
      await expect(popup.getByText("It does not fit.")).toBeVisible();
      await popup.getByRole("button", { name: "Add to schedule" }).click();
      await expect(popup.getByRole("alert").or(popup.getByText(/Tick “Add it anyway”/)).first()).toBeVisible();
      await expect(popup).toBeVisible();
      expect(await rows(title)).toHaveLength(1);
    }
  });

  test("past midnight: a programme early the next morning is a clash", async ({ page }) => {
    const title = `E2E early ${run}`;
    await db.query(
      `INSERT INTO programmes (id, "executiveId", title, "officialStart", "officialEnd", status, "updatedAt") SELECT gen_random_uuid(), "executiveId", $1, '2027-04-14 19:00', '2027-04-14 20:00', 'PLANNED', now() FROM programmes WHERE title = $2`,
      [title, first],
    ); // 00:30 to 01:30 on 15 April, India time
    const popup = await open(page, "/calendar?view=day&date=2027-04-14");
    await popup.getByLabel("Starts at").fill("23:30");
    await popup.getByText("4 h").click();
    await expect(popup.getByText("It does not fit.")).toBeVisible();
    await expect(popup.getByRole("list", { name: "On that day" })).toContainText(title);
  });

  test("sent by somebody who may not add here: nothing is added", async ({ page, browser }) => {
    const allowed = `E2E allowed ${run}`;
    const refused = `E2E refused ${run}`;
    const other = (await db.query(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING id`, [`E2E Quick other ${run}`])).rows[0].id as string;
    try {
      const popup = await open(page, "/calendar?view=day&date=2027-04-16");
      await popup.getByLabel(/^Programme/).fill(allowed);
      const sent = page.waitForRequest((r) => Boolean(r.headers()["next-action"]));
      await popup.getByRole("button", { name: "Add to schedule" }).click();
      const request = await sent;
      await expect(popup).toBeHidden();
      expect(await rows(allowed)).toHaveLength(1); // the request itself is right
      const mine = (await db.query(`SELECT "executiveId" AS id FROM programmes WHERE title = $1`, [allowed])).rows[0].id as string;
      const { "next-action": action, "content-type": type, "next-router-state-tree": tree } = request.headers();
      const body = request.postDataBuffer()!.toString("utf8").replaceAll(allowed, refused).replaceAll("2027-04-16", "2027-04-19"); // a free day, so a refusal is never just a clash
      expect(body).toContain(mine);
      const send = async (who: "pa" | "executive" | null, data: string) => {
        const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: who ? authFile(who) : { cookies: [], origins: [] } });
        await ctx.request.post("/calendar", { headers: { "next-action": action, "content-type": type, "next-router-state-tree": tree, origin: process.env.E2E_BASE_URL! }, data: Buffer.from(data), maxRedirects: 0 });
        await ctx.close();
      };
      await send("pa", body.replaceAll(mine, other)); // not this PA's executive
      await send("executive", body); // an executive reads only
      await send(null, body); // no login
      expect(await rows(refused)).toHaveLength(0);
      await send("pa", body); // control: the same copy from the right person does arrive
      expect(await rows(refused)).toHaveLength(1);
    } finally {
      await db.query(`DELETE FROM executives WHERE id = $1 AND NOT EXISTS (SELECT 1 FROM programmes WHERE "executiveId" = $1)`, [other]);
    }
  });

  test("never on a day that has passed; another day opens that day afterwards", async ({ page }) => {
    const title = `E2E day ${run}`;
    // The Schedule on a past day offers today.
    let popup = await open(page, `/calendar?view=day&date=${yesterday()}`);
    await expect(popup.getByLabel(/^Day/)).not.toHaveValue(yesterday());
    popup = await open(page, "/");
    await popup.getByLabel(/^Programme/).fill(title);
    await popup.getByLabel(/^Day/).fill(yesterday());
    await expect(popup.getByText(/That day has passed/).first()).toBeVisible();
    await popup.getByRole("button", { name: "Add to schedule" }).click();
    await expect(popup.getByText(/That day has passed/)).not.toHaveCount(1); // the server says it too
    expect(await rows(title)).toHaveLength(0);
    await popup.getByLabel(/^Day/).fill(tomorrow());
    await popup.getByLabel("Starts at").fill("21:00");
    await popup.getByRole("button", { name: "Add to schedule" }).click();
    await expect(page).toHaveURL(new RegExp(`/calendar\\?view=day&date=${tomorrow()}`));
    await expect(page.getByRole("main").getByRole("link", { name: title }).first()).toBeVisible();
  });

  test("in Malayalam, with the answer in Malayalam too", async ({ page, context }) => {
    await context.addCookies([{ name: "es-lang", value: "ml", url: process.env.E2E_BASE_URL! }]);
    await page.goto(`/calendar?view=day&date=${DAY}`);
    await page.getByRole("button", { name: "പരിപാടി ചേർക്കുക" }).click();
    const popup = page.getByRole("dialog");
    await expect(popup.getByText("ഈ സമയം ശരിയാകില്ല.")).toBeVisible();
    await expect(popup.getByText(/ഒരേ സമയത്ത്/).first()).toBeVisible();
  });
});

test("an executive has no add button", async ({ browser }) => {
  const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("executive") });
  const page = await ctx.newPage();
  await page.goto("/calendar");
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await expect(page.getByRole("button", { name: "Add programme" })).toHaveCount(0);
  await ctx.close();
});
