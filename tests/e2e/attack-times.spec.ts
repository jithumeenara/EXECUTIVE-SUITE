import { expect, request as pwRequest, test, type Request } from "@playwright/test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { query, signedInPage } from "./helpers";

// Attack tests for the actions of "arrived, left from there, times, sittings and promises", against
// the local test server only: one real tap is captured, and the same request is sent again to each
// action with no login, with text that is not an id, and with values the page never offers.

const tag = Math.random().toString(36).slice(2, 8);
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);
const NAMES = ["markTrip", "saveTripTimes", "keepOddTimes", "closeTodo", "addSittingDays"] as const;
type Name = (typeof NAMES)[number];

/** The ids of the server's actions, as the development build lists them (the newest list wins: old ones stay on disk). */
function actionIds(dir: string) {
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

test("times, sittings and promises refuse a visitor, bad ids and values the page never offers", async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const pid = (await row<{ id: string }>(`INSERT INTO "programmes" ("id", "title", "startsAt", "endsAt", "updatedAt") VALUES (uuidv7(), $1, (now() AT TIME ZONE 'UTC') + interval '2 minutes', (now() AT TIME ZONE 'UTC') + interval '60 minutes', now()) RETURNING "id"`, [`E2E Atk times ${tag}`]))[0].id;
  const page = await signedInPage(browser, "one");
  await page.goto(`/programmes/${pid}?tab=travel`);
  const isAction = (r: Request) => r.method() === "POST" && !!r.headers()["next-action"];
  const [req] = await Promise.all([page.waitForRequest(isAction), page.getByRole("button", { name: /^Arrived/ }).first().click()]);
  const state = async () => (await row(`SELECT p."overAt", p."status", t."departedAt", t."arrivedAt", t."version", t."timesReason" FROM "programmes" p LEFT JOIN "trips" t ON t."programmeId" = p."id" WHERE p."id" = $1::uuid`, [pid]))[0];
  await expect.poll(async () => (await state()).arrivedAt).not.toBeNull();
  // The pages that offer the other actions are built when they are first opened.
  await page.goto("/calendar/2027-02-01");
  await page.goto("/todo");

  const body = req.postDataBuffer()!.toString("latin1");
  const root = /name="0"\r\n\r\n([\s\S]*?)\r\n--/.exec(body)![1];
  const prefix = /name="([^"]*)programmeId"/.exec(body)![1];
  const ids = actionIds(process.env.NEXT_DIST_DIR ?? ".next-e2e");
  for (const n of NAMES) expect(ids.has(n), n).toBe(true);
  const signedIn = page.context().request;
  const visitor = await pwRequest.newContext({ baseURL });
  const send = async (ctx: typeof signedIn, name: Name, fields: Record<string, string>) => {
    const form = new FormData();
    for (const [k, v] of Object.entries(fields)) form.append(prefix + k, v);
    form.append("0", root);
    const r = await ctx.post(name === "addSittingDays" ? "/calendar/2027-02-01" : name === "closeTodo" ? "/todo" : `/programmes/${pid}`, { headers: { "next-action": ids.get(name)!, origin: baseURL!, accept: "text/x-component" }, multipart: form, maxRedirects: 0 });
    expect(r.status(), name).toBeLessThan(500);
    const text = await r.text();
    // The action itself must have answered: an unknown id would prove nothing.
    expect(text, name).not.toContain("Server Action unavailable");
    return text;
  };
  const said = (text: string, say: string) => expect(text).toMatch(new RegExp(`"ok":false,"say":"${say}"`));
  const before = await state();
  const sittings = async () => (await row<{ n: number }>(`SELECT count(*)::int AS n FROM "programmes" WHERE "kind" IN ('parliament', 'assembly')`))[0].n;
  const sat = await sittings();
  const good: Record<Name, Record<string, string>> = {
    markTrip: { programmeId: pid, step: "left", at: "now" },
    saveTripTimes: { programmeId: pid, version: String(before.version), left: "", arrived: "", over: "", overWas: "" },
    keepOddTimes: { programmeId: pid, reason: "because", shown: "" },
    closeTodo: { id: pid, how: "done", note: "x" },
    addSittingDays: { from: "2027-02-01", until: "2027-02-05", house: "assembly" },
  };

  // 1. No login: every one of them, with values that would count.
  for (const n of NAMES) expect(await send(visitor, n, good[n]), n).not.toMatch(/"ok":true/);
  expect(await state()).toEqual(before);
  expect(await sittings()).toBe(sat);

  // 2. Text that is not an id.
  const evil = "1' OR '1'='1";
  for (const n of ["markTrip", "saveTripTimes", "keepOddTimes"] as const) said(await send(signedIn, n, { ...good[n], programmeId: evil }), "invalid");
  said(await send(signedIn, "closeTodo", { ...good.closeTodo, id: evil }), "invalid");

  // 3. Values the page never offers.
  said(await send(signedIn, "markTrip", { ...good.markTrip, step: "attended" }), "invalid");
  said(await send(signedIn, "markTrip", { programmeId: pid, step: "arrived", clock: "99:99" }), "timeWrong");
  said(await send(signedIn, "saveTripTimes", { ...good.saveTripTimes, version: "999" }), "stale");
  said(await send(signedIn, "saveTripTimes", { ...good.saveTripTimes, arrived: "'; DROP TABLE trips; --" }), "timeWrong");
  said(await send(signedIn, "keepOddTimes", { ...good.keepOddTimes, reason: "x".repeat(301) }), "invalid");
  said(await send(signedIn, "keepOddTimes", good.keepOddTimes), "stale");
  said(await send(signedIn, "closeTodo", { ...good.closeTodo, how: "delete" }), "invalid");
  expect(await send(signedIn, "closeTodo", good.closeTodo)).not.toMatch(/"ok":true/);
  expect(await send(signedIn, "addSittingDays", { from: "2027-02-01", until: "2099-02-01", house: "parliament" })).not.toMatch(/"ok":true/);
  expect(await send(signedIn, "addSittingDays", { from: "2027-02-01", until: "2027-02-05", house: "nothing" })).not.toMatch(/"ok":true/);
  expect(await state()).toEqual(before);
  expect(await sittings()).toBe(sat);
  await visitor.dispose();

  // The same way of sending does work with a login: taking the arrival back is saved.
  expect(await send(signedIn, "saveTripTimes", good.saveTripTimes)).toMatch(/"ok":true/);
  expect((await state()).arrivedAt).toBeNull();
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = $1::uuid`, [pid]);
});
