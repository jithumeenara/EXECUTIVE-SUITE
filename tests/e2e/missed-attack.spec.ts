import { expect, request, test } from "@playwright/test";
import pg from "pg";
import { authFile, envValue } from "./helpers";

// Attack tests for the Add popup with a programme kind: the real request is caught and sent again
// without a login, as another role, for an executive the person may not see, and with a forged kind.
const run = Date.now();
const DAY = "2027-03-15";
let db: pg.Client;
let exec: string;
const title = (k: string) => `E2E attack ${k} ${run}`;
const count = async (t: string) => Number((await db.query(`SELECT count(*) FROM programmes WHERE title = $1`, [t])).rows[0].count);

test.describe("Add popup: forged requests", () => {
  test.describe.configure({ mode: "serial" });
  test.use({ storageState: authFile("admin") });
  let caught: { url: string; headers: Record<string, string>; body: string } | null = null;

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    exec = (await db.query(`INSERT INTO executives (id, name, "updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING id`, [`E2E Attack ${run}`])).rows[0].id;
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM programme_status_events WHERE "programmeId" IN (SELECT id FROM programmes WHERE "executiveId" = $1)`, [exec]);
    await db.query(`DELETE FROM programmes WHERE "executiveId" = $1`, [exec]);
    await db.query(`DELETE FROM executives WHERE id = $1`, [exec]);
    await db.end();
  });

  test("the request is caught without saving", async ({ page }) => {
    await page.goto(`/calendar?view=day&date=${DAY}&exec=${exec}`);
    await page.getByRole("button", { name: "Add programme" }).click();
    const popup = page.getByRole("dialog", { name: "Add to the schedule" });
    await popup.getByLabel(/^Programme/).fill(title("base"));
    await expect(popup.getByRole("group", { name: "Kind" }).getByLabel("Official")).toBeChecked();
    await popup.getByRole("group", { name: "Kind" }).getByText("Wedding", { exact: true }).click();
    await page.route("**/calendar**", async (route) => {
      const r = route.request();
      if (r.method() === "POST" && r.headers()["next-action"]) {
        caught = { url: r.url(), headers: r.headers(), body: r.postData() ?? "" };
        await route.abort();
      } else await route.continue();
    });
    await popup.getByRole("button", { name: "Add to schedule" }).click();
    await expect.poll(() => caught !== null).toBe(true);
    expect(caught!.body).toContain("WEDDING");
    expect(await count(title("base"))).toBe(0);
  });

  const send = async (who: "none" | "admin" | "pa" | "executive", change: (body: string) => string) => {
    // "none" needs an explicitly empty sign-in: otherwise the admin state of test.use() is taken.
    const ctx = await request.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: who === "none" ? { cookies: [], origins: [] } : authFile(who) });
    expect((await ctx.storageState()).cookies.length > 0).toBe(who !== "none");
    const { cookie: _c, "content-length": _l, ...headers } = caught!.headers;
    const res = await ctx.post(caught!.url, { headers, data: change(caught!.body), maxRedirects: 0 });
    const status = res.status();
    await ctx.dispose();
    return status;
  };
  const named = (body: string, t: string) => body.replace(title("base"), t);

  test("without a login, nothing is saved", async () => {
    await send("none", (b) => named(b, title("nologin")));
    expect(await count(title("nologin"))).toBe(0);
  });

  test("as the executive, nothing is saved", async () => {
    await send("executive", (b) => named(b, title("executive")));
    expect(await count(title("executive"))).toBe(0);
  });

  test("as a PA who does not have this executive, nothing is saved", async () => {
    await send("pa", (b) => named(b, title("pa")));
    expect(await count(title("pa"))).toBe(0);
  });

  test("a forged kind is refused and the table is untouched", async () => {
    const before = Number((await db.query(`SELECT count(*) FROM programmes`)).rows[0].count);
    for (const forged of ["SUPERADMIN", "OFFICIAL'); DROP TABLE programmes;--", "x".repeat(5000)]) {
      await send("admin", (b) => {
        const changed = named(b, title("forged")).replace(/(name="_?(?:\d+_)?kind"\r\n\r\n)WEDDING/, `$1${forged}`);
        expect(changed).toContain(forged);
        return changed;
      });
    }
    expect(await count(title("forged"))).toBe(0);
    expect(Number((await db.query(`SELECT count(*) FROM programmes`)).rows[0].count)).toBeGreaterThanOrEqual(before);
  });

  test("the same request as admin is saved once, as a wedding, even when sent twice", async () => {
    await send("admin", (b) => named(b, title("ok")));
    await send("admin", (b) => named(b, title("ok")));
    expect((await db.query(`SELECT kind FROM programmes WHERE title = $1`, [title("ok")])).rows).toEqual([{ kind: "WEDDING" }]);
  });
});
