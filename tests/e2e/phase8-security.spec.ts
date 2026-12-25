import { createECDH, createHash, randomBytes, randomInt } from "node:crypto";
import { expect, test } from "@playwright/test";
import { login, query, signedInPage } from "./helpers";
import { buttons, clearSent, pushed, says, sent, taps, telegramDown, work } from "./telegram";

// The findings of the security review of phase 8 (25 Dec 2026), each with its own check. Telegram is
// played (fake-google.mjs): no real chat is ever written to.

const tag = Date.now().toString(36);
const row = (sql: string, p: unknown[] = []) => query<Record<string, unknown>>(sql, p);
const user = async (who: "one" | "two") => String((await row(`SELECT "id" FROM "user" WHERE "username" = $1`, [login(who).username]))[0].id);
const chat = () => randomInt(1_000_000, 9_000_000) * 1000 + 1;
const ONE = chat();
const TWO = chat();
const alerts = (p: string) => row(`SELECT * FROM "alerts" WHERE "programmeId" = $1::uuid ORDER BY "createdAt"`, [p]);

test.describe.configure({ mode: "serial" });
test.use({ actionTimeout: 20_000 });

const linkBoth = async () => {
  await row(`DELETE FROM "telegram_links" WHERE "userId" IN (SELECT "id" FROM "user" WHERE "username" LIKE 'e2e\\_%')`);
  for (const [who, c] of [["one", ONE], ["two", TWO]] as const) await row(`INSERT INTO "telegram_links" ("id","userId","chatId","telegramUserId") VALUES (gen_random_uuid(), $1, $2, $2)`, [await user(who), String(c)]);
};
test.beforeAll(async () => {
  telegramDown(false);
  clearSent();
  await row(`UPDATE "user" SET "alertLabel" = 'pa', "locale" = 'en', "quietFrom" = NULL, "quietUntil" = NULL WHERE "username" IN ($1, $2)`, [login("one").username, login("two").username]);
});
test.beforeEach(linkBoth);
test.afterAll(async () => {
  telegramDown(false);
  await row(`DELETE FROM "telegram_links" WHERE "userId" IN (SELECT "id" FROM "user" WHERE "username" LIKE 'e2e\\_%')`);
  await row(`UPDATE "programmes" SET "status" = 'cancelled' WHERE "title" LIKE $1`, [`E2E Sec % ${tag}`]);
});

async function programme(name: string, minutes = 12) {
  return String((await row(`INSERT INTO "programmes" ("id","title","startsAt","endsAt","updatedAt") VALUES (gen_random_uuid(), $1, now() + $2 * interval '1 minute', now() + ($2 + 90) * interval '1 minute', now()) RETURNING "id"`, [`E2E Sec ${name} ${tag}`, minutes]))[0].id);
}
/** Makes the alert of this programme and closes every other open one (test database only). */
async function made(p: string) {
  work([{ do: "refresh" }]);
  await row(`UPDATE "alerts" SET "state" = 'closed', "answeredAt" = now() WHERE "state" = 'open' AND "programmeId" IS DISTINCT FROM $1::uuid`, [p]);
  expect((await alerts(p)).filter((a) => a.state === "open")).toHaveLength(1);
}
const press = (c: number, text: string) => {
  const m = sent(c).filter((x) => buttons(x).length).at(-1)!;
  return taps(c, buttons(m).find((b) => b.text === text)!.callback_data!, m);
};

test("a chat whose link ended is not told who answered", async () => {
  test.setTimeout(200_000);
  const p = await programme("Ended");
  clearSent();
  await made(p);
  work([{ do: "jobs" }]);
  expect(sent(TWO)).toHaveLength(1);
  await row(`DELETE FROM "telegram_links" WHERE "chatId" = $1`, [String(TWO)]);
  work([{ do: "updates", list: [press(ONE, "10 min")] }, { do: "answers" }]);
  expect((await alerts(p))[0].state).toBe("answered");
  expect(sent(ONE, "editMessageText")).toHaveLength(1);
  expect(sent(TWO)).toHaveLength(1);
  expect(sent(TWO, "editMessageText")).toHaveLength(0);
});

test("somebody who no longer gets this alert is not told “10 more minutes”", async () => {
  test.setTimeout(200_000);
  const p = await programme("Label");
  clearSent();
  await made(p);
  work([{ do: "jobs" }]);
  const two = await user("two");
  await row(`UPDATE "user" SET "alertLabel" = 'none' WHERE "id" = $1`, [two]);
  try {
    work([{ do: "updates", list: [press(ONE, "10 min")] }, { do: "answers" }]);
    expect(sent(TWO)).toHaveLength(1);
  } finally {
    await row(`UPDATE "user" SET "alertLabel" = 'pa' WHERE "id" = $1`, [two]);
  }
});

test("taken off the trip: the buttons go, the new place and the answer are not told", async () => {
  test.setTimeout(200_000);
  const p = await programme("Off");
  clearSent();
  await made(p);
  work([{ do: "jobs" }]);
  const two = await user("two");
  await row(`UPDATE "user" SET "alertLabel" = 'none' WHERE "id" = $1`, [two]);
  try {
    const place = String((await row(`INSERT INTO "places" ("id","name","updatedAt") VALUES (gen_random_uuid(), $1, now()) RETURNING "id"`, [`E2E New place ${tag}`]))[0].id);
    await row(`UPDATE "programmes" SET "placeId" = $2::uuid WHERE "id" = $1::uuid`, [p, place]);
    work([{ do: "refresh" }, { do: "updates", list: [press(ONE, "Left")] }, { do: "answers" }]);
    // The one who still gets it reads the new place; the other one nothing new.
    expect(String(sent(ONE, "editMessageText")[0].text)).toContain(`E2E New place ${tag}`);
    expect(sent(TWO, "editMessageText")).toHaveLength(0);
    const keys = sent(TWO, "editMessageReplyMarkup");
    expect(keys).toHaveLength(1);
    expect(buttons(keys[0])).toHaveLength(0);
  } finally {
    await row(`UPDATE "user" SET "alertLabel" = 'pa' WHERE "id" = $1`, [two]);
  }
});

test("taken off: an old button does not tell the answer, and it goes once Telegram is back", async () => {
  test.setTimeout(200_000);
  const p = await programme("Old button");
  clearSent();
  await made(p);
  work([{ do: "jobs" }]);
  const two = await user("two");
  const old = press(TWO, "10 min");
  await row(`UPDATE "user" SET "alertLabel" = 'none' WHERE "id" = $1`, [two]);
  try {
    work([{ do: "updates", list: [press(ONE, "10 min")] }]);
    // Answered; Telegram cannot be reached just when the buttons should go.
    await row(`UPDATE "alert_deliveries" SET "shownState" = 'open' WHERE "userId" = $1 AND "alertId" = $2::uuid`, [two, (await alerts(p))[0].id]);
    clearSent();
    telegramDown(true);
    work([{ do: "answers" }]);
    telegramDown(false);
    work([{ do: "answers" }]);
    expect(sent(TWO, "editMessageReplyMarkup")).toHaveLength(1);
    work([{ do: "updates", list: [old] }]);
    const told = sent(undefined, "answerCallbackQuery").map((m) => String(m.text ?? ""));
    expect(told).toEqual(["This button is not for you any more."]);
  } finally {
    telegramDown(false);
    await row(`UPDATE "user" SET "alertLabel" = 'pa' WHERE "id" = $1`, [two]);
  }
});

test("a push service in trouble: the phone stays on the list and nothing is used up", async ({ browser }) => {
  test.setTimeout(200_000);
  const me = await user("one");
  await row(`DELETE FROM "push_subscriptions" WHERE "userId" = $1`, [me]);
  const page = await signedInPage(browser, "one");
  await page.goto("/settings/telegram");
  const key = createECDH("prime256v1").generateKeys().toString("base64url");
  await page.evaluate(
    ([endpoint, key]) => {
      const sub = { endpoint, toJSON: () => ({ keys: { p256dh: key, auth: btoa("0123456789abcdef").replace(/=+$/, "") } }) };
      const reg = { pushManager: { getSubscription: async () => sub, subscribe: async () => sub } };
      Notification.requestPermission = async () => "granted";
      Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { register: async () => reg, ready: Promise.resolve(reg) } });
    },
    [`https://fcm.googleapis.com/fcm/send/trouble-${tag}`, key],
  );
  await page.getByRole("button", { name: "Switch on here" }).click();
  await expect(page.getByText("Alerts are on in this browser.")).toBeVisible();
  const p = await programme("Trouble");
  clearSent();
  await made(p);
  work(Array.from({ length: 7 }, () => ({ do: "jobs" })));
  expect(pushed()).toHaveLength(7);
  expect(await row(`SELECT "failures" FROM "push_subscriptions" WHERE "userId" = $1`, [me])).toEqual([{ failures: 0 }]);
  expect(await row(`SELECT d."pushTries", d."pushedAt" FROM "alert_deliveries" d JOIN "alerts" a ON a."id" = d."alertId" WHERE a."programmeId" = $1::uuid AND d."userId" = $2`, [p, me])).toEqual([{ pushTries: 0, pushedAt: null }]);
  await row(`DELETE FROM "push_subscriptions" WHERE "userId" = $1`, [me]);
});

test("Telegram is down: phone alerts still go, and no try is used up", async () => {
  test.setTimeout(200_000);
  const p = await programme("Down");
  clearSent();
  await made(p);
  telegramDown(true);
  work(Array.from({ length: 6 }, () => ({ do: "jobs" })));
  const tries = await row(`SELECT d."attempts", d."sentAt" FROM "alert_deliveries" d JOIN "alerts" a ON a."id" = d."alertId" WHERE a."programmeId" = $1::uuid`, [p]);
  expect(tries.length).toBeGreaterThan(0);
  expect(tries.every((t) => t.attempts === 0 && t.sentAt === null)).toBe(true);
  telegramDown(false);
  work([{ do: "jobs" }]);
  expect(sent(ONE)).toHaveLength(1);
  expect(sent(TWO)).toHaveLength(1);
  expect(pushed()).toHaveLength(0);
});

test("a one-time code does not take a chat that belongs to somebody else", async () => {
  test.setTimeout(200_000);
  const code = randomBytes(24).toString("base64url");
  await row(`DELETE FROM "telegram_links" WHERE "chatId" = $1`, [String(TWO)]);
  await row(`DELETE FROM "telegram_codes" WHERE "userId" = $1`, [await user("two")]);
  await row(`INSERT INTO "telegram_codes" ("userId","codeHash","expiresAt") VALUES ($1, $2, now() + interval '9 minutes')`, [await user("two"), createHash("sha256").update(code).digest("hex")]);
  clearSent();
  work([{ do: "updates", list: [says(ONE, `/start ${code}`)] }]);
  expect(await row(`SELECT "userId" FROM "telegram_links" WHERE "chatId" = $1`, [String(ONE)])).toEqual([{ userId: await user("one") }]);
  expect(String(sent(ONE).at(-1)!.text)).toContain("/stop");
  // After /stop the same code still works.
  work([{ do: "updates", list: [says(ONE, "/stop"), says(ONE, `/start ${code}`)] }]);
  expect(await row(`SELECT "userId" FROM "telegram_links" WHERE "chatId" = $1`, [String(ONE)])).toEqual([{ userId: await user("two") }]);
});

test("“Left” taken back: the question comes again, once", async ({ browser }) => {
  test.setTimeout(200_000);
  const p = await programme("Undo", 14);
  clearSent();
  await made(p);
  work([{ do: "jobs" }]);
  work([{ do: "updates", list: [press(ONE, "Left")] }]);
  expect((await row(`SELECT "departedAt" FROM "trips" WHERE "programmeId" = $1::uuid`, [p]))[0].departedAt).not.toBeNull();
  const page = await signedInPage(browser, "one");
  await page.goto(`/programmes/${p}?tab=travel`);
  await page.getByRole("button", { name: "Marked by mistake? Undo" }).click();
  await expect.poll(async () => (await row(`SELECT "departedAt" FROM "trips" WHERE "programmeId" = $1::uuid`, [p]))[0].departedAt).toBeNull();
  work([{ do: "refresh" }, { do: "refresh" }]);
  expect((await alerts(p)).filter((a) => a.state === "open")).toHaveLength(1);
});

test("wrong passwords sent at the same moment are locked after five", async ({ browser }) => {
  test.setTimeout(200_000);
  const page = await signedInPage(browser, "two");
  await row(`DELETE FROM "telegram_links" WHERE "chatId" = $1`, [String(TWO)]);
  await row(`UPDATE "user" SET "failedSignIns" = 0 WHERE "id" = $1`, [await user("two")]);
  for (const at of ["/settings/telegram", "/settings/password"]) {
    await page.goto(at);
    if (at.endsWith("password")) {
      await page.getByLabel(/Current|Old/).fill("not the password");
      await page.getByLabel("New password", { exact: true }).fill(`E2E-new-pass-${tag}`);
      await page.getByLabel(/again/i).fill(`E2E-new-pass-${tag}`);
    } else await page.getByLabel("Your password").fill("not the password");
    const going = page.waitForRequest((r) => r.method() === "POST" && Boolean(r.headers()["next-action"]));
    await page.locator("main form button[type=submit]").first().click();
    const req = await going;
    await expect(page.locator(".form-answer.is-error")).toBeVisible();
    const before = Number((await row(`SELECT "failedSignIns" FROM "user" WHERE "id" = $1`, [await user("two")]))[0].failedSignIns);
    // From an address of its own, so the lock does not touch the other tests.
    const headers = { "next-action": req.headers()["next-action"], "content-type": req.headers()["content-type"], accept: "text/x-component", origin: process.env.E2E_BASE_URL!, "x-real-ip": `10.77.${randomInt(1, 250)}.${randomInt(1, 250)}` };
    await Promise.all(Array.from({ length: 14 }, () => page.request.post(at, { headers, data: req.postDataBuffer()! })));
    const after = Number((await row(`SELECT "failedSignIns" FROM "user" WHERE "id" = $1`, [await user("two")]))[0].failedSignIns);
    expect(after - before, at).toBe(5);
    await row(`UPDATE "user" SET "failedSignIns" = 0, "lockedUntil" = NULL WHERE "id" = $1`, [await user("two")]);
  }
});
