import { expect, request, test, type Browser } from "@playwright/test";
import pg from "pg";
import { authFile, envValue, type DemoRole } from "./helpers";

// Private programmes, chosen by an Admin: the popup on the programme page, a new private programme
// (nobody else is told), and forged requests and side doors a PA might try.
const run = Date.now();
const DAY = "2027-05-13";
const ist = (s: string) => new Date(`${s}+05:30`);
const T = { set: `E2E private set ${run}`, made: `E2E private new ${run}` };
let db: pg.Client;
let exec: string;
let pa: string;
let programme: string;
let attachment: string;
let task: string;

const as = async (browser: Browser, role: DemoRole) => {
  const ctx = await browser.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile(role) });
  return { ctx, page: await ctx.newPage() };
};
const privacyOf = async (id: string) => (await db.query(`SELECT privacy FROM programmes WHERE id = $1`, [id])).rows[0]?.privacy as string;

test.describe("private programmes: chosen by an Admin", () => {
  test.describe.configure({ mode: "serial" });
  let caught: { url: string; headers: Record<string, string>; body: string } | null = null;

  test.beforeAll(async () => {
    db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
    await db.connect();
    exec = (await db.query(`SELECT id FROM executives WHERE name = 'Hon. Executive (demo)'`)).rows[0].id;
    pa = (await db.query(`SELECT id FROM "user" WHERE email = 'pa@demo.local'`)).rows[0].id;
    programme = (
      await db.query(
        `INSERT INTO programmes (id, "executiveId", title, status, "officialStart", "officialEnd", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'CONFIRMED', $3, $4, now()) RETURNING id`,
        [exec, T.set, ist(`${DAY}T10:00:00`), ist(`${DAY}T11:00:00`)],
      )
    ).rows[0].id;
    attachment = (
      await db.query(`INSERT INTO programme_attachments (id, "programmeId", "fileName", "contentType", "sizeBytes", sha256, "storageKey") VALUES (gen_random_uuid(), $1, 'notice.pdf', 'application/pdf', 1, 'x', $2) RETURNING id`, [programme, `e2e-private-${run}`])
    ).rows[0].id;
    task = (await db.query(`INSERT INTO tasks (id, title, "programmeId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, now()) RETURNING id`, [`E2E private task ${run}`, programme])).rows[0].id;
  });
  test.afterAll(async () => {
    await db.query(`DELETE FROM tasks WHERE id = $1`, [task]);
    await db.query(`DELETE FROM programme_status_events WHERE "programmeId" IN (SELECT id FROM programmes WHERE title = ANY($1))`, [Object.values(T)]);
    await db.query(`DELETE FROM programmes WHERE title = ANY($1)`, [Object.values(T)]);
    await db.end();
  });

  test("the Admin makes it Busy for others in the popup; the request is caught once to replay", async ({ browser }) => {
    const { ctx, page } = await as(browser, "admin");
    await page.goto(`/programmes/${programme}`);
    await expect(page.getByText("Shown to everyone who sees this executive.")).toBeVisible();
    await page.getByRole("button", { name: "Who sees this: Change" }).click();
    const popup = page.getByRole("dialog", { name: "Who sees this" });
    await popup.getByText("Busy for others", { exact: true }).click();
    await expect(popup.getByText("The Admins and the executive always see it.")).toBeVisible();
    // First a caught copy for the forged requests below (not sent), then the real save.
    await page.route(`**/programmes/${programme}`, async (route) => {
      const r = route.request();
      if (r.method() === "POST" && r.headers()["next-action"] && !caught) {
        caught = { url: r.url(), headers: r.headers(), body: r.postData() ?? "" };
        await route.abort();
      } else await route.continue();
    });
    await popup.getByRole("button", { name: "Save" }).click();
    await expect.poll(() => caught !== null).toBe(true);
    expect(await privacyOf(programme)).toBe("OPEN");
    // Now for real, in a fresh page.
    await page.unrouteAll();
    await page.reload();
    await page.getByRole("button", { name: "Who sees this: Change" }).click();
    await popup.getByText("Busy for others", { exact: true }).click();
    await popup.getByRole("button", { name: "Save" }).click();
    await expect(page.getByText("Private · Busy")).toBeVisible();
    expect(await privacyOf(programme)).toBe("BUSY");
    const logged = await db.query(`SELECT summary FROM audit_logs WHERE action = 'programme.privacy' AND "entityId" = $1`, [programme]);
    expect(logged.rows.map((r) => r.summary)).toEqual([`“${T.set}”: shown to Busy for others`]);
    await ctx.close();
  });

  const send = async (who: "none" | "pa" | "executive" | "admin", change: (body: string) => string) => {
    const ctx = await request.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: who === "none" ? { cookies: [], origins: [] } : authFile(who) });
    expect((await ctx.storageState()).cookies.length > 0).toBe(who !== "none");
    const { cookie: _c, "content-length": _l, ...headers } = caught!.headers;
    const res = await ctx.post(caught!.url, { headers, data: change(caught!.body), maxRedirects: 0 });
    const text = await res.text();
    await ctx.dispose();
    return text;
  };

  /** One field of the caught form, whatever prefix React gave the names. */
  const setField = (b: string, field: string, value: string) => b.replace(new RegExp(`(name="[^"]*${field}"\\r\\n\\r\\n)[^\\r]*`), `$1${value}`);
  const addField = (b: string, field: string, value: string) => {
    const boundary = b.split("\r\n")[0];
    const prefix = /name="([^"]*)privacy"/.exec(b)?.[1] ?? "";
    // Where the browser puts the form's fields: before React's own part ("0").
    const own = `${boundary}\r\nContent-Disposition: form-data; name="0"`;
    return b.replace(own, `${boundary}\r\nContent-Disposition: form-data; name="${prefix}${field}"\r\n\r\n${value}\r\n${own}`);
  };

  const toOpen = (b: string) => setField(setField(b, "privacy", "OPEN"), "was", "BUSY|");

  test("a PA, the executive or nobody cannot make it open again", async () => {
    for (const who of ["none", "pa", "executive"] as const) {
      await send(who, toOpen);
      expect(await privacyOf(programme), who).toBe("BUSY");
    }
  });

  test("forged values, a stale form and a person not offered are refused", async () => {
    // As if the form had been opened after the save: "was" is what is stored now.
    const fresh = (b: string) => setField(b, "was", "BUSY|");
    for (const forged of ["PUBLIC", "OPEN'); DROP TABLE programmes;--", "x".repeat(3000)]) {
      await send("admin", (b) => setField(fresh(b), "privacy", forged));
      expect(await privacyOf(programme)).toBe("BUSY");
    }
    // The form still says it was open: somebody changed it meanwhile.
    expect(await send("admin", (b) => setField(b, "privacy", "HIDDEN"))).toContain("Somebody changed this meanwhile");
    expect(await privacyOf(programme)).toBe("BUSY");
    // Somebody who is not offered (an Admin always sees it anyway) cannot be added.
    const admin = (await db.query(`SELECT id FROM "user" WHERE email = 'admin@demo.local'`)).rows[0].id;
    const forgedBody = addField(setField(fresh(caught!.body), "privacy", "HIDDEN"), "person", `u:${admin}`);
    expect(forgedBody).toContain(`u:${admin}`);
    await send("admin", () => forgedBody);
    expect(await privacyOf(programme)).toBe("BUSY");
    expect(Number((await db.query(`SELECT count(*) FROM programme_access WHERE "programmeId" = $1`, [programme])).rows[0].count)).toBe(0);
  });

  test("the PA sees only Busy, and finds no side door", async ({ browser }) => {
    const { ctx, page } = await as(browser, "pa");
    await page.goto(`/calendar?view=day&date=${DAY}&exec=${exec}`);
    await expect(page.getByRole("main").getByText("Busy").first()).toBeVisible();
    expect(await page.content()).not.toContain(T.set);
    for (const path of [`/api/attachments/${attachment}`, `/api/programmes/check?executiveId=${exec}&id=${programme}&start=${DAY}T12:00&end=${DAY}T13:00`]) {
      const res = await page.request.get(path);
      expect(res.status(), path).toBe(404);
    }
    const csv = await page.request.get(`/api/reports/programmes?exec=${exec}&from=${DAY}&to=${DAY}&format=csv`);
    expect(await csv.text()).not.toContain(T.set);
    await page.goto(`/tasks`);
    expect(await page.content()).not.toContain(`E2E private task ${run}`);
    await page.goto(`/programmes/${programme}/brief`);
    expect(await page.content()).not.toContain(T.set);
    await ctx.close();
  });

  test("a trip to it: the PA cannot open its leg nor change it, not even with a caught request", async ({ browser }) => {
    const REF = `E2E-SECRET-${run}`;
    const trip = (await db.query(`INSERT INTO journeys (id, "executiveId", origin, destination, "toProgrammeId", "plannedDeparture", "plannedArrival", "updatedAt") VALUES (gen_random_uuid(), $1, 'Office', 'Secret hall', $2, $3, $4, now()) RETURNING id`, [exec, programme, ist(`${DAY}T07:00:00`), ist(`${DAY}T09:30:00`)])).rows[0].id;
    const leg = (await db.query(`INSERT INTO journey_segments (id, "journeyId", position, mode, "fromPlace", "toPlace", "departAt", "arriveAt", reference, "updatedAt") VALUES (gen_random_uuid(), $1, 1, 'TRAIN', 'Office', 'Secret hall', $2, $3, $4, now()) RETURNING id`, [trip, ist(`${DAY}T07:00:00`), ist(`${DAY}T09:30:00`), REF])).rows[0].id;
    const delay = async () => Number((await db.query(`SELECT "delayMinutes" FROM journey_segments WHERE id = $1`, [leg])).rows[0].delayMinutes);
    try {
      expect(await privacyOf(programme)).toBe("BUSY");
      const pa = await as(browser, "pa");
      await pa.page.goto(`/travel/${trip}/segments/${leg}/edit`);
      expect(await pa.page.content()).not.toContain(REF);
      await pa.ctx.close();
      // The Admin's "Running late" form, caught before it reaches the server, then sent by the PA.
      const admin = await as(browser, "admin");
      await admin.page.goto(`/travel/${trip}`);
      await admin.page.getByRole("button", { name: "Running late" }).first().click();
      const popup = admin.page.getByRole("dialog");
      await popup.getByLabel("Minutes late in all").fill("25");
      let sent: { url: string; headers: Record<string, string>; body: string } | null = null;
      await admin.page.route("**/*", async (route, r) => {
        if (r.method() === "POST" && !sent) {
          sent = { url: r.url(), headers: r.headers(), body: r.postData() ?? "" };
          await route.abort();
        } else await route.continue();
      });
      await popup.getByRole("button", { name: "Save" }).click();
      await expect.poll(() => sent !== null).toBe(true);
      await admin.ctx.close();
      const ctx = await request.newContext({ baseURL: process.env.E2E_BASE_URL!, storageState: authFile("pa") });
      const { cookie: _c, "content-length": _l, ...headers } = sent!.headers;
      await ctx.post(sent!.url, { headers, data: sent!.body, maxRedirects: 0 });
      await ctx.dispose();
      expect(await delay()).toBe(0);
    } finally {
      await db.query(`DELETE FROM journeys WHERE id = $1`, [trip]);
    }
  });

  test("the invitation it was made from is not shown to the PA either", async ({ browser }) => {
    const EVENT = `E2E private invitation ${run}`;
    const inv = (await db.query(`INSERT INTO event_invitations (id, "executiveId", "receivedOn", "fromName", "eventTitle", status, "programmeId", "updatedAt") VALUES (gen_random_uuid(), $1, $2, 'E2E sender', $3, 'ACCEPTED', $4, now()) RETURNING id`, [exec, DAY, EVENT, programme])).rows[0].id;
    try {
      expect(await privacyOf(programme)).toBe("BUSY");
      const { ctx, page } = await as(browser, "pa");
      // Without a search: the search box would show the words typed.
      await page.goto(`/invitations?view=all`);
      await expect(page.locator("main h1").first()).toBeVisible();
      expect(await page.content()).not.toContain(EVENT);
      await page.goto(`/invitations/${inv}`);
      expect(await page.content()).not.toContain(EVENT);
      await ctx.close();
      const admin = await as(browser, "admin");
      await admin.page.goto(`/invitations?view=all`);
      await expect(admin.page.getByRole("main").getByText(EVENT).first()).toBeVisible();
      await admin.ctx.close();
    } finally {
      await db.query(`DELETE FROM event_invitations WHERE id = $1`, [inv]);
    }
  });

  test("a new programme made hidden by the Admin: no alert reaches the PA", async ({ browser }) => {
    const { ctx, page } = await as(browser, "admin");
    await page.goto(`/programmes/new?exec=${exec}&date=2027-05-14`);
    await page.getByLabel(/^Programme title/).fill(T.made);
    await page.getByRole("group", { name: "Who sees this" }).getByText("Hidden", { exact: true }).click();
    await expect(page.getByText("Others do not see it at all.")).toBeVisible();
    await page.getByRole("button", { name: "Create programme" }).click();
    await expect(page.getByRole("heading", { name: T.made })).toBeVisible();
    await expect(page.getByText("Private · Hidden")).toBeVisible();
    const id = (await db.query(`SELECT id, privacy FROM programmes WHERE title = $1`, [T.made])).rows[0];
    expect(id.privacy).toBe("HIDDEN");
    const told = await db.query(`SELECT "userId" FROM notifications WHERE href = $1`, [`/programmes/${id.id}`]);
    expect(told.rows.map((r) => r.userId)).not.toContain(pa);
    await ctx.close();
  });
});
