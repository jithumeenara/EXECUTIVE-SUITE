import { expect, test, type Page } from "@playwright/test";
import { noConsoleErrors, query, signedInPage } from "./helpers";

// Phase 5 (REBUILD.md 10, 11): adding a programme, the clash check, an invitation on top,
// postponing, marking on ഇന്ന്, promises, and the same answer showing on the calendar and list.
// Titles carry a random tag, so runs do not meet each other. Only the programme made to be
// deleted is deleted.

const tag = Math.random().toString(36).slice(2, 8);
// A day of its own for this run, far enough ahead, with nothing left on it (or the three
// days after it) by an earlier run.
let off = 0;
const ist = (offsetDays: number) => {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(d);
};
test.beforeAll(async () => {
  for (let i = 0; i < 50 && !off; i++) {
    const n = 30 + Math.floor(Math.random() * 600);
    const taken = await query(`SELECT 1 FROM "programmes" WHERE "startsAt" < $2::timestamptz AT TIME ZONE 'UTC' AND "endsAt" > $1::timestamptz AT TIME ZONE 'UTC' LIMIT 1`, [`${ist(n)}T00:00:00+05:30`, `${ist(n + 4)}T00:00:00+05:30`]);
    if (!taken.length) off = n;
  }
  expect(off, "four free days").toBeGreaterThan(0);
});
const dmy = (k: string) => k.split("-").reverse().join("/");

const toPage = (page: Page) => page.waitForURL(/\/programmes\/[0-9a-f-]{36}$/, { timeout: 45_000 });

/** Saves the form; a clash with another run's programme of yesterday is saved anyway. */
async function save(page: Page) {
  await page.getByRole("button", { name: "Add", exact: true }).click();
  const anyway = page.getByRole("button", { name: "Add anyway" });
  await Promise.race([toPage(page), anyway.waitFor({ timeout: 45_000 }).then(() => anyway.click()).then(() => toPage(page)).catch(() => undefined)]);
}

async function addProgramme(page: Page, v: { title: string; date: string; start: string; reach?: string; place?: string; phone?: string; invitation?: boolean; invitedBy?: string }) {
  await page.goto(`/programmes/new${v.invitation ? "?invitation=1" : ""}`);
  await page.getByLabel("Name of the programme").fill(v.title);
  if (v.invitedBy) await page.getByLabel("Invited by").fill(v.invitedBy);
  await page.getByLabel("Date").fill(v.date);
  await page.locator("#start").fill(v.start);
  await expect(page.locator("#end")).toHaveCount(0);
  if (v.reach) await page.getByLabel("Be there by").fill(v.reach);
  if (v.place) await page.getByLabel("Place").fill(v.place);
  if (v.phone) await page.getByLabel("Phone number").fill(v.phone);
}

test("add, clash, invitation, postpone, mark, promise: every screen shows the same", async ({ browser }) => {
  test.setTimeout(600_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const day = ist(off);
  const a = `E2E Hall opening ${tag}`;
  const b = `E2E Library day ${tag}`;

  // 1. Add: a double tap makes one programme.
  await addProgramme(page, { title: a, date: day, start: "10:00", place: `E2E Town hall ${tag}`, phone: "94470 12345" });
  await page.getByRole("button", { name: "Add", exact: true }).dblclick();
  await toPage(page);
  await expect(page.getByRole("heading", { level: 1, name: a })).toBeVisible();
  await expect(page.locator(".pill")).toHaveText("Upcoming");
  await expect(page.getByRole("link", { name: "94470 12345" })).toHaveAttribute("href", "tel:9447012345");
  expect(await query(`SELECT 1 FROM "programmes" WHERE "title" = $1`, [a])).toHaveLength(1);
  // The phone is sealed, never stored as typed.
  const sealed = await query<{ contactPhoneSealed: string }>(`SELECT "contactPhoneSealed" FROM "programmes" WHERE "title" = $1`, [a]);
  expect(sealed[0].contactPhoneSealed).not.toContain("9447012345");
  const aUrl = page.url();

  // 2. A clash is shown first; "Add anyway" saves it.
  await addProgramme(page, { title: b, date: day, start: "10:30" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator(".form-answer.is-error")).toContainText("clashes");
  await expect(page.locator(".form-answer.is-error")).toContainText(a);
  expect(await query(`SELECT 1 FROM "programmes" WHERE "title" = $1`, [b])).toHaveLength(0);
  await expect(page.getByLabel("Name of the programme")).toHaveValue(b);
  await page.getByRole("button", { name: "Add anyway" }).click();
  await toPage(page);
  await expect(page.getByRole("heading", { level: 1, name: b })).toBeVisible();

  // 3. The day shows both, in time order.
  await page.goto(`/calendar/${day}`);
  const items = page.locator(".tl-item");
  await expect(items.filter({ hasText: a })).toHaveCount(1);
  await expect(items.filter({ hasText: b })).toHaveCount(1);

  // 4. An invitation is not on the schedule until accepted.
  const inv = `E2E School centenary ${tag}`;
  const invDay = ist(off + 1);
  await addProgramme(page, { title: inv, date: invDay, start: "11:30", invitation: true, invitedBy: "Headmaster" });
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await toPage(page);
  await expect(page.locator(".pill")).toHaveText("Invitation");
  await page.goto(`/calendar/${invDay}`);
  await expect(page.locator(".tl-item").filter({ hasText: inv })).toHaveCount(0);
  await page.goto("/programmes?f=invitations");
  const card = page.locator(".inv-card").filter({ hasText: inv });
  await expect(card).toContainText("Invitation · Headmaster");
  await card.getByRole("button", { name: "Accept" }).click();
  await expect(page.locator(".inv-card").filter({ hasText: inv })).toHaveCount(0);
  await page.goto(`/calendar/${invDay}`);
  await expect(page.locator(".tl-item").filter({ hasText: inv })).toHaveCount(1);

  // 5. Postpone: the old day keeps a violet card that points to the new day.
  const newDay = ist(off + 2);
  await page.goto(aUrl);
  await page.getByRole("button", { name: "Postponed" }).click();
  await page.getByLabel("New date").fill(newDay);
  await page.getByRole("button", { name: "Postpone", exact: true }).click();
  await page.waitForURL((u) => u.href !== aUrl && /\/programmes\/[0-9a-f-]{36}$/.test(u.pathname), { timeout: 45_000 });
  await expect(page.getByRole("link", { name: `Postponed from ${dmy(day)}` })).toBeVisible();
  await page.goto(`/calendar/${day}`);
  await expect(page.locator(".tl-item.st-put").filter({ hasText: a })).toContainText(`Postponed → ${dmy(newDay).slice(0, 5)}`);
  await page.goto(`/calendar/${newDay}`);
  await expect(page.locator(".tl-item.st-next").filter({ hasText: a })).toHaveCount(1);
  expect(await query(`SELECT "status" FROM "programmes" WHERE "title" = $1 ORDER BY "startsAt"`, [a])).toEqual([{ status: "postponed" }, { status: "planned" }]);

  // 6. Mark on ഇന്ന്: a programme of yesterday waits for an answer; the answer shows everywhere.
  const past = `E2E Anganwadi ${tag}`;
  const yesterday = ist(-1);
  await addProgramme(page, { title: past, date: yesterday, start: "09:00" });
  await save(page);
  await expect(page.locator(".pill")).toHaveText("Needs marking");
  await page.goto("/?tab=answers");
  const ask = page.locator(".ask-row").filter({ hasText: past });
  // Only the first five stand open; the rest open with one tap.
  const more = page.getByText(/^See \d+ more$/);
  await expect(page.locator(".ask-row").first()).toBeVisible();
  if (await more.isVisible()) await more.click();
  await expect(ask).toBeVisible();
  await ask.getByRole("button", { name: "Attended" }).click();
  await expect(page.locator(".ask-row").filter({ hasText: past })).toHaveCount(0);
  await page.goto(`/calendar/${yesterday}`);
  await expect(page.locator(".tl-item.st-done").filter({ hasText: past })).toHaveCount(1);
  await page.goto(`/programmes?f=done&q=${encodeURIComponent(past)}`);
  await expect(page.locator(".tl-item").filter({ hasText: past })).toHaveCount(1);
  await page.goto(`/programmes?f=ask&q=${encodeURIComponent(past)}`);
  await expect(page.locator(".tl-item").filter({ hasText: past })).toHaveCount(0);

  // 7. A promise on a programme comes on ചെയ്യാനുള്ളവ and on ഇന്ന്; ticked, it leaves both.
  const promise = `E2E Send books ${tag}`;
  await page.goto(`/programmes?f=done&q=${encodeURIComponent(past)}`);
  await page.locator(".tl-item").filter({ hasText: past }).click();
  await page.getByRole("tab", { name: "Promises" }).click();
  await page.getByPlaceholder("What was promised?").fill(promise);
  await page.getByLabel("By when").fill(ist(0));
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator(".todo-row").filter({ hasText: promise })).toBeVisible();
  await page.goto("/?tab=answers");
  await expect(page.locator(".list-row").filter({ hasText: promise })).toBeVisible();
  await page.goto("/todo");
  const row = page.locator(".promise").filter({ hasText: promise });
  await row.getByRole("button", { name: "Done without a work" }).click();
  // Asked what was done; it closes only then (DECISIONS 74).
  const how = page.getByRole("alertdialog", { name: "What was done?" });
  await how.getByRole("textbox").fill("Sent by post");
  await how.getByRole("button", { name: "OK" }).click();
  await expect(page.locator(".promise.is-kept").filter({ hasText: promise })).toContainText("Sent by post");
  await page.goto("/?tab=answers");
  await expect(page.locator(".list-row").filter({ hasText: promise })).toHaveCount(0);

  // 8. The history has one line per change, without the phone.
  const h = await query<{ action: string; summary: string }>(
    `SELECT "action", "summary" FROM "audit_logs" WHERE "summary" LIKE $1 ORDER BY "createdAt"`,
    [`%${tag}%`],
  );
  expect(h.map((x) => x.action)).toEqual(expect.arrayContaining(["programme.create", "invitation.create", "invitation.accept", "programme.postpone", "programme.status", "todo.create", "todo.done"]));
  for (const x of h) expect(x.summary).not.toContain("9447012345");

  clean();
  await page.context().close();
});

test("visitors get nothing: pages go to sign-in, files and actions are refused", async ({ request }) => {
  for (const path of ["/programmes/new", "/calendar", "/programmes", "/todo"]) {
    const r = await request.get(path, { maxRedirects: 0 });
    expect([307, 200], path).toContain(r.status());
    // A page that streams sends the visitor on with a redirect inside the page; the form is never in it.
    const body = await r.text();
    expect(body, path).not.toContain('name="title"');
    if (r.status() === 200) expect(body, path).toContain("/login");
  }
  const f = await request.get("/api/files/00000000-0000-0000-0000-000000000000");
  expect(f.status()).toBe(401);
  expect(f.headers()["cache-control"]).toContain("no-store");
});

test("the form keeps working in Malayalam and the words are there", async ({ browser }) => {
  const page = await signedInPage(browser, "two");
  const clean = noConsoleErrors(page);
  await page.context().addCookies([{ name: "es-lang", value: "ml", url: process.env.E2E_BASE_URL! }]);
  await page.goto("/programmes/new");
  await expect(page.getByRole("heading", { name: "പരിപാടി ചേർക്കുക" })).toBeVisible();
  await expect(page.getByText("ഔദ്യോഗികം")).toBeVisible();
  await page.getByRole("button", { name: "ചേർക്കുക", exact: true }).click();
  await expect(page.locator(".form-answer.is-error")).toContainText("പരിപാടിയുടെ പേര്");
  await page.goto("/calendar");
  await expect(page.locator(".cal-legend").first()).toContainText("മാർക്ക്");
  clean();
  await page.context().close();
});

/** A one-page PDF with a line of text, with a correct cross-reference table. */
function onePagePdf(text: string): Buffer {
  const objs = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 420 595] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
    `<< /Length ${text.length + 30} >>\nstream\nBT /F1 28 Tf 40 500 Td (${text}) Tj ET\nendstream`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
  ];
  let out = "%PDF-1.4\n";
  const at: number[] = [];
  objs.forEach((o, i) => {
    at.push(out.length);
    out += `${i + 1} 0 obj\n${o}\nendobj\n`;
  });
  const xref = out.length;
  out += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, "0")} 00000 n \n`).join("")}`;
  out += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(out, "latin1");
}

test("a PDF letter shows small, opens full screen, downloads; delete asks once and keeps the promises", async ({ browser }) => {
  test.setTimeout(300_000);
  const page = await signedInPage(browser, "one");
  const clean = noConsoleErrors(page);
  const day = ist(off + 3);
  const title = `E2E Temple festival ${tag}`;

  await addProgramme(page, { title, date: day, start: "16:00" });
  await page.getByLabel("Attachment", { exact: true }).setInputFiles({ name: "letter.pdf", mimeType: "application/pdf", buffer: onePagePdf("Invitation E2E") });
  await save(page);
  const url = page.url();
  const id = url.split("/").pop()!;

  // The letter is a small first-page picture under the title.
  const card = page.locator(".prog-letter-pdf .file-card");
  await expect(card).toBeVisible();
  await expect(card.locator(".pdf-thumb.is-ok canvas")).toBeVisible({ timeout: 30_000 });
  const drawn = await card.locator("canvas").evaluate((c: HTMLCanvasElement) => c.width > 0 && c.height > 0);
  expect(drawn).toBe(true);

  // A tap opens it full screen, every page drawn, with Download.
  await card.click();
  await page.waitForURL(new RegExp(`/programmes/${id}/letter\\?f=`));
  await expect(page.locator(".pdf-pages canvas")).toHaveCount(1);
  await expect(page.locator(".pdf-pages")).not.toHaveAttribute("aria-busy", "true", { timeout: 30_000 });
  const fileId = new URL(page.url()).searchParams.get("f")!;
  await expect(page.getByRole("link", { name: "Download" })).toHaveAttribute("href", `/api/files/${fileId}`);
  const res = await page.request.get(`/api/files/${fileId}`);
  expect(res.status()).toBe(200);
  expect(res.headers()["content-disposition"]).toContain("attachment");
  expect(res.headers()["content-type"]).toBe("application/pdf");
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect(page.locator(".pdf-pages.is-big")).toHaveCount(1);
  await page.getByRole("link", { name: "Close" }).click();
  await page.waitForURL(url);

  // A promise on it, then delete: the sheet asks first, "Keep it" keeps it.
  const promise = `E2E Bring the lamp ${tag}`;
  await page.getByRole("tab", { name: "Promises" }).click();
  await page.locator("#todo-text").fill(promise);
  await page.locator(".todo-add").getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.locator(".todo-row").filter({ hasText: promise })).toHaveCount(1);
  await page.getByRole("button", { name: "Delete this programme" }).click();
  const sheet = page.getByRole("dialog");
  await expect(sheet).toContainText("Its promises stay on To do.");
  await sheet.getByRole("button", { name: "Keep it" }).click();
  await expect(sheet).toBeHidden();
  expect(await query(`SELECT 1 FROM "programmes" WHERE "id" = $1::uuid`, [id])).toHaveLength(1);

  // A double tap on Delete deletes once and goes to the day.
  await page.getByRole("button", { name: "Delete this programme" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).dblclick();
  await page.waitForURL(new RegExp(`/calendar/${day}$`), { timeout: 45_000 });
  await expect(page.locator(".tl-item").filter({ hasText: title })).toHaveCount(0);
  expect(await query(`SELECT 1 FROM "programmes" WHERE "id" = $1::uuid`, [id])).toHaveLength(0);
  expect(await query(`SELECT 1 FROM "programme_files" WHERE "id" = $1::uuid`, [fileId])).toHaveLength(0);
  expect((await page.request.get(`/api/files/${fileId}`)).status()).toBe(404);
  const del = await query<{ summary: string }>(`SELECT "summary" FROM "audit_logs" WHERE "action" = 'programme.delete' AND "entityId" = $1`, [id]);
  expect(del).toHaveLength(1);
  expect(del[0].summary).toContain(title);

  // The promise stays on To do.
  await page.goto("/todo");
  await expect(page.getByText(promise)).toBeVisible();
  // The list shows 300 at most: what these runs leave would push out what the next ones look for.
  await query(`DELETE FROM "todos" WHERE "text" LIKE 'E2E Bring the lamp %'`);

  // The page of the deleted programme is not there any more.
  await page.goto(url);
  await expect(page.getByRole("heading", { level: 1, name: title })).toHaveCount(0);

  clean();
  await page.context().close();
});
