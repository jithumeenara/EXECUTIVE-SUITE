import { createHash, randomUUID } from "node:crypto";
import { expect, request, test } from "@playwright/test";
import { login, noConsoleErrors, query, signedInPage } from "./helpers";

// Chemban says names, titles and times (owner, 31 Dec 2026): the app writes the line down, the voice maker fetches it with
// its key and sends the recording. Nothing of a private programme is ever written down.
test.describe.configure({ mode: "serial" });

const MARK = "E2E T42 ";
const row = <T extends Record<string, unknown>>(sql: string, p: unknown[] = []) => query<T>(sql, p);
const user = (who: "ga" | "one") => login(who).username;
const lines = () => row<{ id: string; text: string; madeAt: Date | null; tries: number }>(`SELECT "id", "text", "madeAt", "tries" FROM "voice_lines" ORDER BY "needAt"`);
/** Not a sound, only its first bytes: enough for what the app looks at. */
const mp3 = (n = 4000) => Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x44]), Buffer.alloc(n)]);
const TODAY = `"startsAt" + interval '330 minutes' >= date_trunc('day', (now() AT TIME ZONE 'UTC') + interval '330 minutes') AND "startsAt" + interval '330 minutes' < date_trunc('day', (now() AT TIME ZONE 'UTC') + interval '330 minutes') + interval '2 days'`;

let others: { id: string; status: string }[] = [];
let had: { value: string }[] = [];
test.beforeAll(async () => {
  others = await row(`SELECT "id", "status" FROM "programmes" WHERE "status" IN ('planned', 'attended') AND ${TODAY}`);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "id" = ANY($1::uuid[])`, [others.map((o) => o.id)]);
  had = await row(`SELECT "value" FROM "system_settings" WHERE "key" = 'voice.makerKey'`);
  await row(`DELETE FROM "system_settings" WHERE "key" = 'voice.makerKey'`);
  await row(`DELETE FROM "voice_lines"`);
  await row(`DELETE FROM "worker_heartbeats" WHERE "name" = 'voice-maker'`);
  await row(`UPDATE "user" SET "homeView" = 'dashboard', "mascot" = true, "mascotAllowed" = true WHERE "username" = $1`, [user("one")]);
});
test.afterAll(async () => {
  await row(`DELETE FROM "programmes" WHERE "title" LIKE $1`, [`${MARK}%`]);
  for (const o of others) await row(`UPDATE "programmes" SET "status" = $2 WHERE "id" = $1::uuid`, [o.id, o.status]);
  await row(`DELETE FROM "system_settings" WHERE "key" = 'voice.makerKey'`);
  if (had[0]) await row(`INSERT INTO "system_settings" ("key","value","updatedAt") VALUES ('voice.makerKey', $1, now())`, [had[0].value]);
  await row(`DELETE FROM "voice_lines"`);
  await row(`UPDATE "user" SET "homeView" = 'today', "mascotAllowed" = false WHERE "username" = $1`, [user("one")]);
});

test("the maker gets the lines with its key alone, and the dashboard plays what it sends", async ({ browser, baseURL }) => {
  test.setTimeout(240_000);
  const add = async (x: string, kind = "official") => row(`INSERT INTO "programmes" ("id","title","kind","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, $2, (now() AT TIME ZONE 'UTC') + interval '70 minutes', (now() AT TIME ZONE 'UTC') + interval '100 minutes', now())`, [MARK + x, kind]);
  await add("Library day");
  const one = await signedInPage(browser, "one");
  const clean = noConsoleErrors(one);
  // No maker: nothing is written down.
  await one.goto("/");
  await expect(one.locator(".mascot:visible .sr-only")).toContainText(`${MARK}Library day`);
  await one.waitForTimeout(800);
  expect(await lines()).toHaveLength(0);

  // The Global Admin makes the key: shown once, kept only as its SHA-256.
  const ga = await signedInPage(browser, "ga");
  await ga.setViewportSize({ width: 360, height: 800 });
  await ga.goto("/settings/system");
  await ga.getByRole("button", { name: "Make a key" }).click();
  const box = ga.getByLabel("Key", { exact: true });
  await expect(box).toHaveValue(/^esv_[\w-]{43}$/);
  const key = await box.inputValue();
  expect(await ga.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect((await row(`SELECT "value" FROM "system_settings" WHERE "key" = 'voice.makerKey'`))[0].value).toBe(createHash("sha256").update(key).digest("hex"));
  await ga.getByRole("button", { name: "I have pasted it" }).click();
  await expect(ga.getByText("The computer has not come yet")).toBeVisible();
  expect(await ga.content()).not.toContain(key);
  expect((await row(`SELECT "summary", "after"::text AS a FROM "audit_logs" WHERE "action" = 'system.voiceKey.save' ORDER BY "createdAt" DESC LIMIT 1`))[0]).toEqual({ summary: "Key for the voice maker made", a: '{"set": true}' });

  // Nobody else gets in: no key, a wrong one, or a signed-in browser.
  const out = await request.newContext({ baseURL: baseURL! });
  const take = (k?: string) => out.post("/api/voice-maker", { headers: k ? { authorization: `Bearer ${k}` } : {} });
  for (const r of [await take(), await take("esv_" + "A".repeat(43)), await take("x' OR 1=1"), await one.context().request.post("/api/voice-maker"), await ga.context().request.put(`/api/voice-maker?id=${randomUUID()}`, { data: mp3() })]) expect(r.status()).toBe(404);
  expect(await lines()).toHaveLength(0);

  // A private one beside it: its title is in no line, whoever opens the page.
  await add("Secret dinner", "private");
  await row(`UPDATE "programmes" SET "startsAt" = "startsAt" + interval '1 hour', "endsAt" = "endsAt" + interval '1 hour' WHERE "title" = $1`, [`${MARK}Secret dinner`]);
  await one.goto("/");
  await expect.poll(async () => (await lines()).filter((l) => l.text.includes("Library day")).length).toBeGreaterThan(0);
  const got = await take(key);
  expect(got.status()).toBe(200);
  const first = (await got.json()) as { id: string; text: string; locale: string; feel: string };
  expect(Object.keys(first).sort()).toEqual(["feel", "id", "locale", "text", "tries"]);
  const all = await lines();
  expect(all.some((l) => /Secret|dinner/.test(l.text))).toBe(false);
  for (const l of all) expect(l.text).not.toMatch(/[<>{}“”]|\d:\d\d/);

  // Only an MP3 of a line that was taken counts, and the first one.
  const send = (id: string, data: Buffer, k = key) => out.put(`/api/voice-maker?id=${id}`, { headers: { authorization: `Bearer ${k}`, "content-type": "audio/mpeg" }, data });
  expect((await send(first.id, Buffer.from("<script>alert(1)</script>".repeat(40)))).status()).toBe(415);
  expect((await send(first.id, mp3(700_000))).status()).toBe(413);
  expect((await send(randomUUID(), mp3())).status()).toBe(409);
  expect((await send("1; DROP TABLE", mp3())).status()).toBe(404);
  expect((await send(all.find((l) => l.tries === 0 && l.id !== first.id)!.id, mp3())).status()).toBe(409);
  // Everything that waits is made; then nothing waits.
  expect((await send(first.id, mp3())).status()).toBe(201);
  expect((await send(first.id, mp3(5000))).status()).toBe(409);
  for (let i = 0; i < 60; i++) {
    const r = await take(key);
    if (r.status() === 204) break;
    expect((await send(((await r.json()) as { id: string }).id, mp3())).status()).toBe(201);
  }
  expect((await take(key)).status()).toBe(204);

  // The page has the line in full now, only for somebody who is signed in; phones ask for it in parts.
  await one.goto("/");
  const url = await expect.poll(async () => /\/api\/voice\/[0-9a-f-]{36}/.exec(await one.content())?.[0] ?? "").toMatch(/^\/api/).then(async () => /\/api\/voice\/[0-9a-f-]{36}/.exec(await one.content())![0]);
  expect((await out.get(url)).status()).toBe(401);
  // Signed in, but not chosen for the mascot.
  await row(`UPDATE "user" SET "mascotAllowed" = false WHERE "username" = $1`, [user("ga")]);
  expect((await ga.context().request.get(url)).status()).toBe(404);
  const part = await one.context().request.get(url, { headers: { range: "bytes=0-1" } });
  expect([part.status(), part.headers()["content-range"], part.headers()["content-type"], (await part.body()).length]).toEqual([206, "bytes 0-1/4004", "audio/mpeg", 2]);
  expect((await one.context().request.get(url, { headers: { range: "bytes=9000-" } })).status()).toBe(416);
  expect((await one.context().request.get(url)).headers()["cache-control"]).toContain("no-store");
  expect((await one.context().request.get(`/api/voice/${randomUUID()}`)).status()).toBe(404);

  // Another name: the lines with the old one go.
  const id = (await row<{ id: string }>(`SELECT "id" FROM "programmes" WHERE "title" = $1`, [`${MARK}Library day`]))[0].id;
  // The first recording on the page may be the greeting by name: this one holds the title.
  const titled = `/api/voice/${(await lines()).find((l) => l.madeAt && l.text.includes("Library day"))!.id}`;
  expect((await one.context().request.get(titled)).status()).toBe(200);
  await ga.goto(`/programmes/${id}/edit`);
  await ga.locator('input[name="title"]:visible').fill(`${MARK}Reading day`);
  await ga.getByRole("button", { name: "Save", exact: true }).first().click();
  await expect.poll(async () => (await row<{ title: string }>(`SELECT "title" FROM "programmes" WHERE "id" = $1::uuid`, [id]))[0].title).toBe(`${MARK}Reading day`);
  expect((await lines()).some((l) => l.text.includes("Library day"))).toBe(false);
  expect((await one.context().request.get(titled)).status()).toBe(404);
  await one.goto("/");
  await expect.poll(async () => (await lines()).filter((l) => l.text.includes("Reading day")).length).toBeGreaterThan(0);

  // Made private: no line with its title stays, made or not.
  await ga.goto(`/programmes/${id}/edit`);
  await ga.locator('label.kind-chip:has(input[name="kind"][value="private"]):visible').click();
  await ga.getByRole("button", { name: "Save", exact: true }).first().click();
  await expect.poll(async () => (await row<{ kind: string }>(`SELECT "kind" FROM "programmes" WHERE "id" = $1::uuid`, [id]))[0].kind).toBe("private");
  expect((await lines()).some((l) => l.text.includes("Reading day"))).toBe(false);

  // Removed: shut out at once.
  await ga.goto("/settings/system");
  await expect(ga.getByText("The computer is making the voice")).toBeVisible();
  await ga.getByRole("button", { name: "Remove the voice key" }).click();
  await ga.getByRole("alertdialog", { name: "Remove this?" }).getByRole("button", { name: "OK" }).click();
  await expect(ga.getByRole("button", { name: "Make a key" })).toBeVisible();
  expect((await take(key)).status()).toBe(404);
  expect(await lines()).toHaveLength(0);
  clean();
});
