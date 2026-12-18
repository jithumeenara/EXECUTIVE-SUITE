import { expect, test, type Page } from "@playwright/test";
import { authFile, freshIp, strongPassword, openAddUser } from "./helpers";

// A confirmed programme's time, venue or cancellation needs the Primary PA (or Lead PA):
// a backup PA's change becomes a request, and nothing moves until it is approved.

const BASE = process.env.E2E_BASE_URL!;
const DAY = "2027-02-10";

async function setBackup(admin: Page, paLabel: string, on: boolean) {
  await admin.goto("/settings/executives");
  await admin.getByRole("link", { name: /Hon\. Executive \(demo\)/ }).first().click();
  const box = admin.getByRole("checkbox", { name: new RegExp(paLabel) });
  if (on) await box.check();
  else await box.uncheck();
  await admin.getByRole("button", { name: "Save PAs" }).click();
  await expect(admin.getByText("PAs saved.")).toBeVisible();
}

test.describe("programme change approval", () => {
  test.use({ storageState: authFile("superadmin") });

  test("backup PA asks, Primary PA decides, cancelling needs a reason", async ({ page, browser }) => {
    test.setTimeout(240_000);
    const id = Date.now();
    const name = `E2E Backup PA ${id}`;
    const email = `e2e-backup-${id}@test.local`;
    const password = strongPassword();
    const title = `E2E Approval ${id}`;

    // The Primary PA (demo "Anu") creates a confirmed programme.
    const primaryCtx = await browser.newContext({ baseURL: BASE, storageState: authFile("pa") });
    const primary = await primaryCtx.newPage();
    await primary.goto("/programmes/new");
    await primary.getByLabel("Programme title").fill(title);
    await primary.getByLabel("Official start").fill(`${DAY}T10:00`);
    await primary.getByLabel("Official end").fill(`${DAY}T11:00`);
    await primary.getByLabel("Status").selectOption("CONFIRMED");
    // A new programme cannot start as completed, cancelled or postponed, even with a forged form.
    await primary.getByLabel("Status").evaluate((el) => {
      const o = document.createElement("option");
      o.value = "COMPLETED";
      o.text = "Completed";
      el.appendChild(o);
      (el as HTMLSelectElement).value = "COMPLETED";
    });
    await primary.getByRole("button", { name: "Create programme" }).click();
    await expect(primary.getByText("Choose a valid status.").first()).toBeVisible();
    await expect(primary).toHaveURL(/\/programmes\/new/);
    await primary.getByLabel("Status").selectOption("CONFIRMED");
    await primary.getByRole("button", { name: "Create programme" }).click();
    await expect(primary).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
    const programmeUrl = new URL(primary.url()).pathname;

    // A backup PA.
    await page.goto("/settings/users");
    const create = await openAddUser(page);
    await create.getByLabel("Full name").fill(name);
    await create.getByLabel("Email").fill(email);
    await create.getByLabel("Role").selectOption({ label: "Personal Assistant" });
    await create.getByLabel("Temporary password").fill(password);
    await create.getByRole("button", { name: "Create account", exact: true }).click();
    await expect(page).toHaveURL(/\/settings\/users\/[^/]+$/);
    await setBackup(page, name, true);

    const backupCtx = await browser.newContext({ baseURL: BASE, extraHTTPHeaders: freshIp() });
    const backup = await backupCtx.newPage();
    try {
      await backup.goto("/login");
      await backup.getByLabel("Email").fill(email);
      await backup.getByLabel("Password", { exact: true }).fill(password);
      await backup.getByRole("button", { name: "Sign in" }).click();
      await expect(backup).toHaveURL(/\/$/);

      // The backup PA cannot take it back to planning, and sees "Request cancellation".
      await backup.goto(programmeUrl);
      await backup.getByRole("button", { name: /change status/i }).click();
      await expect(backup.getByText("Request cancellation")).toBeVisible();
      await expect(backup.getByRole("button", { name: "Mark planned" })).toHaveCount(0);

      // Nor delete or postpone it (deleting and re-creating would get around the approval).
      await expect(backup.getByRole("button", { name: "Delete programme" })).toHaveCount(0);
      await expect(backup.getByText("Mark postponed")).toHaveCount(0);
      // Attacker-style: post the Primary PA's own delete form from the backup PA's session.
      await primary.goto(programmeUrl);
      const deleteForm = primary.locator("form").filter({ has: primary.getByRole("button", { name: "Delete programme" }) });
      const actionField = await deleteForm.locator('input[name^="$ACTION_ID_"]').getAttribute("name");
      expect(actionField).toBeTruthy();
      await backupCtx.request.post(`${BASE}${programmeUrl}`, { headers: { origin: BASE }, multipart: { [actionField!]: "", id: programmeUrl.split("/").pop()! } });
      const stillThere = await primary.goto(programmeUrl);
      expect(stillThere?.status()).toBe(200);
      await expect(primary.getByRole("heading", { name: title })).toBeVisible();

      // A new time without a reason is refused; with a reason it becomes a request.
      await backup.goto(`${programmeUrl}/edit`);
      await expect(backup.getByText("This programme is confirmed.")).toBeVisible();
      await backup.getByLabel("Official start").fill(`${DAY}T15:00`);
      await backup.getByLabel("Official end").fill(`${DAY}T16:00`);
      await backup.locator("summary", { hasText: "Description and notes" }).click();
      await backup.getByLabel("Internal notes").fill("Organisers asked for the afternoon.");
      await backup.getByRole("button", { name: "Save changes" }).click();
      await expect(backup.getByText("Give a reason (at least 5 characters).").first()).toBeVisible();
      await backup.getByLabel("Reason for a new time or venue").fill("Organisers moved it to the afternoon");
      await backup.getByRole("button", { name: "Save changes" }).click();
      await expect(backup).toHaveURL(new RegExp(`${programmeUrl}$`));
      const request = backup.locator("section").filter({ has: backup.getByRole("heading", { name: "New time waiting for approval" }) });
      await expect(request.getByText("Organisers moved it to the afternoon")).toBeVisible();
      await expect(request.getByRole("button", { name: "Withdraw request" })).toBeVisible();
      // Official time unchanged; the other details were saved.
      await expect(backup.getByText("10:00–11:00").first()).toBeVisible();
      await expect(backup.getByText("Organisers asked for the afternoon.")).toBeVisible();

      // The Primary PA is told, sees the request on the dashboard, and approves it.
      await primary.goto("/notifications");
      await expect(primary.getByText(`Change to approve: ${title}`).first()).toBeVisible();
      await primary.goto("/");
      await expect(primary.getByText(/Schedule changes to approve: \d+/)).toBeVisible();
      await primary.goto("/programmes/requests");
      await expect(primary.getByRole("link", { name: title })).toBeVisible();
      await primary.goto(programmeUrl);
      await primary.getByRole("button", { name: "Approve change" }).click();
      // The request card goes away and the new time is official.
      await expect(primary.getByRole("heading", { name: "New time waiting for approval" })).toHaveCount(0);
      await primary.reload();
      await expect(primary.getByText("15:00–16:00").first()).toBeVisible();

      // The backup PA is told; the executive is told the schedule changed.
      await backup.goto("/notifications");
      await expect(backup.getByText(`Approved: change of ${title}`).first()).toBeVisible();
      const execCtx = await browser.newContext({ baseURL: BASE, storageState: authFile("executive") });
      const exec = await execCtx.newPage();
      await exec.goto("/notifications");
      await expect(exec.getByText(`Schedule change: ${title}`).first()).toBeVisible();
      await execCtx.close();

      // Cancelling: a reason is required; the backup PA's cancellation goes for approval and is rejected.
      await backup.goto(programmeUrl);
      await backup.getByRole("button", { name: /change status/i }).click();
      await backup.getByText("Request cancellation").click();
      await backup.getByRole("button", { name: "Send for approval" }).click();
      await expect(backup.getByText("Give a reason (at least 5 characters).").first()).toBeVisible();
      await backup.getByLabel("Reason for cancelling").fill("Executive unwell");
      await backup.getByRole("button", { name: "Send for approval" }).click();
      await expect(backup.getByText(/Sent for approval/)).toBeVisible();
      await primary.goto(programmeUrl);
      const cancelCard = primary.locator("section").filter({ has: primary.getByRole("heading", { name: "Cancellation waiting for approval" }) });
      await cancelCard.getByRole("button", { name: "Reject" }).click();
      await expect(cancelCard.getByText("Say why you reject it.").first()).toBeVisible();
      await cancelCard.getByLabel("Note").fill("He is attending; confirmed by phone");
      await cancelCard.getByRole("button", { name: "Reject" }).click();
      await expect(primary.getByRole("heading", { name: "Cancellation waiting for approval" })).toHaveCount(0);
      await expect(primary.getByText("Confirmed", { exact: true }).first()).toBeVisible();
      await backup.goto("/notifications");
      await expect(backup.getByText(`Not approved: cancellation of ${title}`).first()).toBeVisible();

      // While the Primary PA is away they hand the approvals to the backup PA (SET-03).
      // Before that, the backup PA cannot hand anything over.
      await backup.goto("/programmes/requests");
      await expect(backup.getByRole("button", { name: "Hand over approvals" })).toHaveCount(0);
      await primary.goto("/programmes/requests");
      const lendCard = primary.locator("section").filter({ has: primary.getByRole("heading", { name: "Approvals while you are away" }) });
      const lend = async () => {
        const exec = lendCard.getByLabel("Executive", { exact: true });
        if ((await exec.count()) > 0) await exec.selectOption((await exec.locator("option", { hasText: /Hon\. Executive \(demo\)/ }).first().getAttribute("value"))!);
        await lendCard.getByLabel("Backup PA").selectOption({ label: name });
        await lendCard.getByRole("button", { name: "Hand over approvals" }).click();
      };
      await lend();
      await expect(lendCard.getByText(`Handed over. ${name} has been told.`)).toBeVisible();
      await expect(lendCard.getByText(new RegExp(`${name} approves for Hon\\. Executive \\(demo\\)`))).toBeVisible();
      // The same days again are refused: one person holds a day.
      await lend();
      await expect(lendCard.getByText(new RegExp(`${name} already approves for`))).toBeVisible();
      // The backup PA is told and may now cancel directly.
      await backup.goto("/notifications");
      await expect(backup.getByText(/You approve for Hon\. Executive \(demo\)/).first()).toBeVisible();
      await backup.goto(programmeUrl);
      await backup.getByRole("button", { name: /change status/i }).click();
      await expect(backup.getByText("Cancel programme", { exact: true }).first()).toBeVisible();
      await expect(backup.getByText("Request cancellation")).toHaveCount(0);
      // They give it back; from then on it is a request again.
      await backup.goto("/programmes/requests");
      const theirs = backup.locator("section").filter({ has: backup.getByRole("heading", { name: "Approvals while you are away" }) });
      await theirs.getByRole("button", { name: "Give back" }).click();
      // Nothing is left for them to see there.
      await expect(backup.getByRole("heading", { name: "Approvals while you are away" })).toHaveCount(0);
      await backup.goto(programmeUrl);
      await backup.getByRole("button", { name: /change status/i }).click();
      await expect(backup.getByText("Request cancellation")).toBeVisible();

      // The Primary PA cancels directly, with a reason that goes to the history.
      await primary.goto(programmeUrl);
      await primary.getByRole("button", { name: /change status/i }).click();
      await primary.getByText("Cancel programme", { exact: true }).first().click();
      await primary.getByLabel("Reason for cancelling").fill("Organisers called it off");
      await primary.getByRole("button", { name: "Cancel programme" }).click();
      // Wait for the save itself ("Mark planned" is also offered while it is still confirmed).
      await expect(primary.locator("section").filter({ has: primary.getByRole("heading", { name: "Status" }) }).getByText("Cancelled", { exact: true })).toBeVisible();
      await primary.reload();
      await expect(primary.getByText("Organisers called it off").first()).toBeVisible();

      // Only an approver brings a cancelled programme back, and the backup PA cannot delete it.
      await backup.goto(programmeUrl);
      await expect(backup.getByText("Cancelled", { exact: true }).first()).toBeVisible();
      await expect(backup.getByRole("button", { name: "Mark planned" })).toHaveCount(0);
      await expect(backup.getByRole("button", { name: "Delete programme" })).toHaveCount(0);
    } finally {
      await setBackup(page, name, false);
      await backupCtx.close();
      // Remove the test programme and block the test account.
      await primary.goto(programmeUrl);
      primary.once("dialog", (d) => d.accept());
      await primary.getByRole("button", { name: "Delete programme" }).click();
      await primaryCtx.close();
      await page.goto("/settings/users");
      await page.getByRole("link", { name: new RegExp(name) }).click();
      page.once("dialog", (d) => d.accept());
      await page.getByRole("button", { name: "Block account", exact: true }).click();
      await expect(page.getByRole("button", { name: "Unblock account", exact: true })).toBeVisible();
    }
  });

  test("a draft that clashes goes on the schedule only with “Save anyway” and a reason", async ({ browser }) => {
    const id = Date.now();
    const ctx = await browser.newContext({ baseURL: BASE, storageState: authFile("pa") });
    const pa = await ctx.newPage();
    const made: string[] = [];
    const create = async (title: string, start: string, end: string, status: string) => {
      await pa.goto("/programmes/new");
      await pa.getByLabel("Programme title").fill(title);
      await pa.getByLabel("Official start").fill(`2027-02-11T${start}`);
      await pa.getByLabel("Official end").fill(`2027-02-11T${end}`);
      await pa.getByLabel("Status").selectOption(status);
      await pa.getByRole("button", { name: "Create programme" }).click();
      await expect(pa).toHaveURL(/\/programmes\/[0-9a-f-]{36}$/);
      made.push(new URL(pa.url()).pathname);
    };
    try {
      await create(`E2E Clash A ${id}`, "10:00", "11:00", "CONFIRMED");
      // A draft is not clash-checked when saved…
      await create(`E2E Clash B ${id}`, "10:30", "11:30", "DRAFT");
      // …but confirming it is: the plain button is replaced by the Save-anyway form.
      await pa.locator("summary", { hasText: "Mark confirmed" }).click();
      const form = pa.locator("details[open]");
      await expect(form.getByText(/This time clashes with the day's plan/)).toBeVisible();
      await form.getByRole("button", { name: "Mark confirmed" }).click();
      await expect(form.getByText("Give a reason (at least 5 characters).").first()).toBeVisible();
      await expect(pa.getByText("Draft", { exact: true }).first()).toBeVisible();
      await form.getByLabel("Save anyway: the time is fixed by the organisers or the clash is intended.").check();
      await form.getByLabel("Reason").fill("Organisers fixed both times");
      await form.getByRole("button", { name: "Mark confirmed" }).click();
      // The page refreshes itself once it is saved.
      await expect(pa.getByText("Confirmed", { exact: true }).first()).toBeVisible();
      await expect(pa.locator("summary", { hasText: "Mark confirmed" })).toHaveCount(0);
    } finally {
      for (const url of made) {
        await pa.goto(url);
        pa.once("dialog", (d) => d.accept());
        await pa.getByRole("button", { name: "Delete programme" }).click();
        await expect(pa).toHaveURL(/\/programmes$/);
      }
      await ctx.close();
    }
  });
});
