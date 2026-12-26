import { expect, request as pwRequest, test } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// The links about the vehicle there (update 7): the organisers write the driver in, the office says yes;
// the driver sees one arrival and whom to call. Then the attacks: a made-up token, a second send, script
// in the fields, a link that ended, too many tries, no login for the office's side. E2e database only.

const tag = Math.random().toString(36).slice(2, 8);
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);
// Also after a failure: a flight without a vehicle asks the office on Telegram in other tests.
test.afterAll(() => row(`DELETE FROM "trip_legs" WHERE "toText" LIKE $1`, [`%${tag}`]));
const idOf = async (sql: string, p: unknown[] = []) => (await row<{ id: string }>(sql, p))[0].id;

test("the organisers send the driver in, the office takes it, the driver has a page of their own", async ({ browser, baseURL }) => {
  test.setTimeout(420_000);
  const leg = await idOf(`INSERT INTO "trip_legs" ("id", "position", "mode", "carrier", "fromText", "toText", "departsAt", "arrivesAt", "rideState", "updatedAt") VALUES (uuidv7(), 1, 'flight', '6E 77', 'Kochi', $1, now() + interval '1 hour', now() + interval '3 hours', 'asked', now()) RETURNING "id"`, [`Delhi ${tag}`]);
  const contactPhone = "9876512345";
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  // Somebody the driver may call: added in the app, so that the phone is sealed as always.
  await page.goto("/settings/people/new");
  await page.getByLabel("Name", { exact: true }).fill(`E2E Along ${tag}`);
  await page.getByLabel("Phone").fill(contactPhone);
  await page.getByRole("button", { name: "Add a person" }).click();
  await page.waitForURL(/\/settings\/people$/);

  // 1. The link for who arranges it: made once, shown once.
  await page.goto(`/tickets/${leg}`);
  await page.getByRole("button", { name: "Link to send the driver’s details" }).click();
  let sheet = page.getByRole("dialog", { name: "Link to send the driver’s details" });
  await sheet.getByRole("button").filter({ hasText: /link/i }).dblclick();
  const fill = await sheet.getByRole("textbox").inputValue();
  expect(fill).toMatch(/\/ride\/[\w-]{32}(\?l=\w\w)?$/);
  expect(await row(`SELECT 1 FROM "ride_links" WHERE "legId" = $1::uuid`, [leg])).toHaveLength(1);
  const token = /\/ride\/([\w-]{32})/.exec(fill)![1];
  expect(JSON.stringify(await row(`SELECT * FROM "ride_links" WHERE "legId" = $1::uuid`, [leg]))).not.toContain(token);

  // 2. The organisers, without a login, on a phone.
  const outside = await browser.newContext({ viewport: { width: 360, height: 800 }, baseURL });
  const visitor = await outside.newPage();
  const cleanOut = noConsoleErrors(visitor);
  const opened = await visitor.goto(fill);
  // Only the name of the site goes on, never the address with its token.
  expect(opened!.headers()["referrer-policy"]).toBe("strict-origin");
  await expect(visitor.getByText(`Delhi ${tag}`)).toBeVisible();
  expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  expect(await visitor.content()).not.toContain(contactPhone);
  await visitor.getByLabel("Driver’s name").fill(`<img src=x onerror=alert(1)> ${tag}`);
  await visitor.getByLabel("Driver’s phone").fill("abc");
  await visitor.getByRole("button", { name: "Send", exact: true }).click();
  await expect(visitor.locator(".form-answer.is-error")).toBeVisible();
  await visitor.getByLabel("Driver’s phone").fill("9876500077");
  await visitor.getByLabel("Vehicle and number").fill("Ertiga DL 3C 9");
  await visitor.getByLabel("Where the driver waits").fill("Exit 4");
  const posted = visitor.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await visitor.getByRole("button", { name: "Send", exact: true }).dblclick();
  const req = await posted;
  await expect(visitor.getByRole("heading", { name: "Sent. Thank you." }).or(visitor.locator(".form-answer.is-ok"))).toBeVisible();

  // 3. The same request again, with another driver: used already. A made-up token: over, and nothing else.
  const again = await visitor.request.post(new URL(fill).pathname, { headers: { "next-action": req.headers()["next-action"], origin: baseURL!, "content-type": req.headers()["content-type"], accept: "text/x-component" }, data: Buffer.from(req.postDataBuffer()!.toString("latin1").replace("9876500077", "9000000000"), "latin1") });
  expect(await again.text()).toMatch(/"ok":false,"say":"linkUsed"/);
  await visitor.goto(`/ride/${"A".repeat(32)}`);
  await expect(visitor.getByRole("heading", { name: "This link does not work any more" })).toBeVisible();
  for (const bad of ["x", "../../etc/passwd", `${"A".repeat(31)}'`]) expect((await visitor.request.get(`/ride/${encodeURIComponent(bad)}`)).status()).toBeLessThan(500);

  // 4. Nothing counts before the office says so; the page shows it as text only.
  expect((await row(`SELECT "pickupName", "rideState" FROM "trip_legs" WHERE "id" = $1::uuid`, [leg]))[0]).toEqual({ pickupName: null, rideState: "asked" });
  await page.goto(`/tickets/${leg}`);
  const sentIn = page.getByRole("group", { name: "Sent in through the link" });
  await expect(sentIn).toContainText("9876500077");
  await expect(sentIn.locator("img")).toHaveCount(0);
  await sentIn.getByRole("button", { name: "Yes, this one" }).dblclick();
  await expect(sentIn).toBeHidden();
  const kept = (await row<{ pickupPhoneSealed: string; rideState: string }>(`SELECT "pickupPhoneSealed", "rideState" FROM "trip_legs" WHERE "id" = $1::uuid`, [leg]))[0];
  expect(kept.rideState).toBe("asked");
  expect(kept.pickupPhoneSealed).not.toContain("9876500077");

  // 5. The driver's link: whom to call is asked for; the page has the arrival, a new time by itself, one number.
  await page.getByRole("button", { name: "Link for the driver" }).click();
  sheet = page.getByRole("dialog", { name: "Link for the driver" });
  await sheet.getByLabel(/Whom may the driver call/).selectOption({ label: `E2E Along ${tag}` });
  await sheet.getByRole("button").filter({ hasText: /link/i }).click();
  const forDriver = await sheet.getByRole("textbox").inputValue();
  await visitor.goto(forDriver);
  await expect(visitor.getByText("Exit 4")).toBeVisible();
  await expect(visitor.getByRole("link", { name: `Call E2E Along ${tag}` })).toHaveAttribute("href", `tel:${contactPhone}`);
  await expect(visitor.getByRole("button", { name: "Send", exact: true })).toHaveCount(0);
  expect(await visitor.content()).not.toContain("9876500077");
  // The arrival moved to a day after tomorrow: the number waits for that day.
  await row(`UPDATE "trip_legs" SET "arrivesAt" = now() + interval '3 days' WHERE "id" = $1::uuid`, [leg]);
  await visitor.reload();
  await expect(visitor.getByText("The number shows here on the day of arrival.")).toBeVisible();
  expect(await visitor.content()).not.toContain(contactPhone);

  // 6. Ended by the office: over at once. Called off or long past: over too.
  await page.goto(`/tickets/${leg}`);
  await page.getByRole("button", { name: "End it" }).click();
  await expect(page.getByText("A link works now")).toHaveCount(0);
  await visitor.reload();
  await expect(visitor.getByRole("heading", { name: "This link does not work any more" })).toBeVisible();
  await expect(visitor.getByText(`Delhi ${tag}`)).toHaveCount(0);

  // 7. History: that it happened, never the phone or the token.
  const audits = await row<{ action: string; line: string }>(`SELECT "action", a::text AS "line" FROM "audit_logs" a WHERE a."entityId" = $1`, [leg]);
  expect(audits.filter((a) => a.action === "rideLink.sent")).toHaveLength(1);
  expect(audits.filter((a) => a.action === "rideLink.create")).toHaveLength(2);
  for (const a of audits) for (const secret of [token, "9876500077", contactPhone]) expect(a.line).not.toContain(secret);
  clean();
  cleanOut();
  await outside.close();
  await row(`DELETE FROM "trip_legs" WHERE "id" = $1::uuid`, [leg]);
});

test("a fill link takes so many tries and no more; guesses are slowed down", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const leg = await idOf(`INSERT INTO "trip_legs" ("id", "position", "mode", "fromText", "toText", "departsAt", "arrivesAt", "rideState", "updatedAt") VALUES (uuidv7(), 1, 'train', 'Kollam', $1, now() + interval '1 hour', now() + interval '3 hours', 'asked', now()) RETURNING "id"`, [`Kozhikode ${tag}`]);
  const page = await signedInPage(browser, "one");
  await page.goto(`/tickets/${leg}`);
  await page.getByRole("button", { name: "Link to send the driver’s details" }).click();
  const sheet = page.getByRole("dialog", { name: "Link to send the driver’s details" });
  await sheet.getByRole("button").filter({ hasText: /link/i }).click();
  const url = await sheet.getByRole("textbox").inputValue();
  const outside = await browser.newContext({ baseURL });
  const visitor = await outside.newPage();
  await visitor.goto(url);
  await visitor.getByLabel("Driver’s name").fill("X");
  await visitor.getByLabel("Driver’s phone").fill("abc");
  const posted = visitor.waitForRequest((r) => r.method() === "POST" && !!r.headers()["next-action"]);
  await visitor.getByRole("button", { name: "Send", exact: true }).click();
  const req = await posted;
  await expect(visitor.locator(".form-answer.is-error")).toBeVisible();
  const token = /\/ride\/([\w-]{32})/.exec(url)![1];
  const send = async (t: string) => {
    const r = await visitor.request.post(new URL(url).pathname, { headers: { "next-action": req.headers()["next-action"], origin: baseURL!, "content-type": req.headers()["content-type"], accept: "text/x-component" }, data: Buffer.from(req.postDataBuffer()!.toString("latin1").replaceAll(token, t), "latin1") });
    expect(r.status()).toBeLessThan(500);
    return /"say":"(\w+)"/.exec(await r.text())?.[1];
  };
  const tries = new Set<string | undefined>();
  for (let i = 0; i < 60 && !tries.has("linkOver"); i++) tries.add(await send(token));
  expect(tries).toContain("linkOver");
  const guesses = new Set<string | undefined>();
  for (let i = 0; i < 25; i++) guesses.add(await send(`${"B".repeat(30)}${String(i).padStart(2, "0")}`));
  expect(guesses).toContain("tooManySends");
  expect(await row(`SELECT 1 FROM "ride_links" WHERE "legId" = $1::uuid AND "usedAt" IS NOT NULL`, [leg])).toHaveLength(0);
  // The office's own side is closed to a visitor.
  const nobody = await pwRequest.newContext({ baseURL });
  const shut = await (await nobody.get(`/tickets/${leg}`, { maxRedirects: 0 })).text();
  expect(shut).not.toContain(tag);
  const lost = await outside.newPage();
  await lost.goto(`/tickets/${leg}`);
  await lost.waitForURL(/\/login/);
  await nobody.dispose();
  await outside.close();
  await row(`DELETE FROM "trip_legs" WHERE "id" = $1::uuid`, [leg]);
});
