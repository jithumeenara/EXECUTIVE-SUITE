import { existsSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { expect, test, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from "@playwright/test";
import pg from "pg";

type Who = "ga" | "one" | "two";

export function login(who: Who): { username: string; password: string } {
  return JSON.parse(readFileSync(join(process.cwd(), ".dev", "e2e-logins.json"), "utf8"))[who];
}

type State = Awaited<ReturnType<import("@playwright/test").BrowserContext["storageState"]>>;
// One sign-in per login and test worker: the app allows 5 sign-ins a minute from one address, and
// the suite opens many pages. Kept in .dev (not in git), so the worker that starts after a failed test
// does not sign in again. A kept session that no longer works is replaced by a new sign-in.
const keptFile = (who: Who) => join(process.cwd(), ".dev", `e2e-session-${who}.json`);
const kept = {
  get: (who: Who) => (existsSync(keptFile(who)) ? (JSON.parse(readFileSync(keptFile(who), "utf8")) as State) : undefined),
  set: (who: Who, state: State) => writeFileSync(keptFile(who), JSON.stringify(state)),
  delete: (who: Who) => rmSync(keptFile(who), { force: true }),
};

/** Pages of files that are done are closed: dozens of open ones make the test server slower with every file. */
const opened: { file: string; ctx: BrowserContext }[] = [];
async function open(browser: Browser, options: BrowserContextOptions): Promise<BrowserContext> {
  const file = test.info().file;
  for (const x of opened.filter((o) => o.file !== file)) await x.ctx.close().catch(() => undefined);
  opened.splice(0, opened.length, ...opened.filter((o) => o.file === file));
  const ctx = await browser.newContext(options);
  opened.push({ file, ctx });
  return ctx;
}

/** A new browser context signed in as `who`, through the sign-in page like a person (once per run). */
export async function signedInPage(browser: Browser, who: Who): Promise<Page> {
  const state = kept.get(who);
  if (state) {
    const ctx = await open(browser, { viewport: { width: 390, height: 844 }, storageState: state });
    // Asked directly: a page streams in first and is sent to the sign-in page a moment later.
    const alive = await (await ctx.request.get("/api/auth/get-session")).json().catch(() => null);
    if (alive?.user) {
      const page = await ctx.newPage();
      await page.goto("/more");
      return page;
    }
    await ctx.close();
    kept.delete(who);
  }
  const ctx = await open(browser, { viewport: { width: 390, height: 844 } });
  const page = await ctx.newPage();
  const l = login(who);
  // The limit of 5 sign-ins a minute has its own test; quick tests one after another must not run into it here.
  await query(`UPDATE "rateLimit" SET "count" = 0 WHERE "key" LIKE $1`, ["%/sign-in/username"]);
  await page.goto("/login");
  await page.getByLabel("Mail ID or user name").fill(l.username);
  await page.getByLabel("Password").fill(l.password);
  await page.getByRole("button", { name: "Sign in" }).click();
  // A refusal (such as too many sign-ins) fails at once instead of waiting for the test's timeout.
  const alert = page.locator(".form-answer[role=alert]");
  const moved = page.waitForURL((u) => !u.pathname.startsWith("/login")).then(
    () => "moved" as const,
    () => "stuck" as const,
  );
  const refused = alert.waitFor({ timeout: 60_000 }).then(
    () => "refused" as const,
    () => "quiet" as const,
  );
  let first = await Promise.race([moved, refused]);
  if (first === "quiet") first = await moved;
  if (first === "stuck") first = await refused;
  if (first === "refused") throw new Error(`Sign-in refused: ${await alert.innerText()}`);
  if (first !== "moved") throw new Error("Sign-in did not open the app");
  // The question about other devices has its own test (phase38).
  await page.evaluate(() => sessionStorage.removeItem("es.justIn"));
  kept.set(who, await ctx.storageState());
  return page;
}

export async function query<T extends pg.QueryResultRow>(sql: string, params: unknown[] = []): Promise<T[]> {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  await db.connect();
  try {
    return (await db.query<T>(sql, params)).rows;
  } finally {
    await db.end();
  }
}

/** This person (and car) drives to that programme only, as the office would choose it: written alone on the trip it would be put back to the usual one. */
export async function drivesTo(programmeId: string, driverId: string | null, vehicleId: string | null = null) {
  await query(
    `WITH c AS (INSERT INTO "car_choices" ("programmeId","fromAt","untilAt","onlyHere","kind","driverId","vehicleId") SELECT "id", "startsAt", "startsAt" + interval '1 day', true, 'list', $2::uuid, $3::uuid FROM "programmes" WHERE "id" = $1::uuid RETURNING "id")
     INSERT INTO "trips" ("id","programmeId","driverId","vehicleId","carChoiceId","updatedAt") SELECT uuidv7(), $1::uuid, $2::uuid, $3::uuid, c."id", now() FROM c
     ON CONFLICT ("programmeId") DO UPDATE SET "driverId" = EXCLUDED."driverId", "vehicleId" = EXCLUDED."vehicleId", "carChoiceId" = EXCLUDED."carChoiceId"`,
    [programmeId, driverId, vehicleId],
  );
}

/** The first sign-in asks two things, and both may wait. */
export async function laterTwice(page: Page) {
  const later = page.locator(".welcome:visible").getByText("Later", { exact: true });
  await later.click();
  await page.waitForURL(/step=2/);
  await later.click();
  await page.waitForURL((u) => u.pathname === "/");
}

/** Puts a login on a trip as somebody going along, or off it again; makes a person for the login when there is none. */
export async function goesAlong(who: Who, programmeId: string, on = true) {
  const user = (await query<{ id: string }>(`SELECT "id" FROM "user" WHERE "username" = $1`, [login(who).username]))[0].id;
  const person =
    (await query<{ id: string }>(`SELECT "id" FROM "people" WHERE "userId" = $1 AND "active"`, [user]))[0]?.id ??
    (await query<{ id: string }>(`INSERT INTO "people" ("id","name","role","locale","userId","updatedAt") VALUES (gen_random_uuid(), $1, 'staff', 'en', $2, now()) RETURNING "id"`, [`E2E along ${who}`, user]))[0].id;
  const trip = (await query<{ id: string }>(`INSERT INTO "trips" ("id","programmeId","updatedAt") VALUES (gen_random_uuid(), $1::uuid, now()) ON CONFLICT ("programmeId") DO UPDATE SET "updatedAt" = now() RETURNING "id"`, [programmeId]))[0].id;
  if (on) await query(`INSERT INTO "trip_people" ("tripId","personId") VALUES ($1::uuid, $2::uuid) ON CONFLICT DO NOTHING`, [trip, person]);
  else await query(`DELETE FROM "trip_people" WHERE "tripId" = $1::uuid AND "personId" = $2::uuid`, [trip, person]);
}

/** The ids of the server's actions, as the development build lists them (the newest list wins: old ones stay on disk). */
export function actionIds(dir: string) {
  const ids = new Map<string, string>();
  const lists: { at: number; p: string }[] = [];
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f);
      const at = statSync(p);
      if (at.isDirectory()) walk(p);
      else if (f === "server-reference-manifest.json") lists.push({ at: at.mtimeMs, p });
    }
  };
  walk(dir);
  for (const { p } of lists.sort((a, b) => a.at - b.at)) {
    const { node = {} } = JSON.parse(readFileSync(p, "utf8")) as { node?: Record<string, { exportedName?: string }> };
    for (const [id, a] of Object.entries(node)) if (a.exportedName) ids.set(a.exportedName, id);
  }
  return ids;
}

export const noConsoleErrors = (page: Page) => {
  const errors: string[] = [];
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  return () => expect(errors).toEqual([]);
};

/** Opens the row of a key or the bot on the System page: "+ Add …" or the one that is there. */
export async function openKey(page: Page, what: "bot" | "server" | "map") {
  const name = { bot: /^(Add the bot|Telegram bot)/, server: /^(Add the server key|Server key)/, map: /^(Add the map key|Map key)/ }[what];
  await page.locator(".key-row").filter({ visible: true }).and(page.getByRole("button", { name })).click();
}

/** The Global Admin puts the test bot in, or another token over it. */
export async function putBot(page: Page, token: string) {
  await page.goto("/settings/system");
  await openKey(page, "bot");
  await page.getByLabel("Bot token").fill(token);
  await page.getByRole("button", { name: /Save the bot|Change the bot/ }).click();
  await expect(page.getByLabel("Bot token")).toHaveCount(0);
  await expect(page.getByText("Added · @es_test_bot")).toBeVisible();
}
