import { beforeEach, describe, expect, it, vi } from "vitest";

// The Global Admin's Server Actions refuse every other login by themselves, without the proxy in
// front of their pages (src/proxy.ts is only the first gate). The real actions and the real
// authorize() run here; only the session, the database and Next.js request parts are stand-ins.

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({ headers: async () => new Headers(), cookies: async () => ({ getAll: () => [] }) }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), refresh: vi.fn() }));
vi.mock("better-auth/crypto", () => ({ hashPassword: async () => "hash" }));

const state = vi.hoisted(() => ({
  session: null as null | { user: { id: string } },
  users: new Map<string, { id: string; name: string; username: string; role: string; active: boolean; locale: string }>(),
  writes: 0,
}));

vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: async () => state.session } } }));
vi.mock("@/lib/db", () => ({
  prisma: {
    user: { findUnique: async ({ where }: { where: { id: string } }) => state.users.get(where.id) ?? null },
    $transaction: async () => {
      state.writes++;
      throw new Error("reached the database");
    },
    $executeRaw: async () => {
      state.writes++;
      throw new Error("reached the database");
    },
  },
}));

const { setRecipient } = await import("@/app/(tabs)/settings/alerts/actions");
const { saveMascotLogins } = await import("@/app/(tabs)/settings/mascot/actions");
const { saveLimits } = await import("@/app/(tabs)/settings/alerts/actions");
const { findPerson, saveContact, saveMonths } = await import("@/app/(tabs)/settings/privacy/actions");
const { checkBot, checkGoogleKeys, saveGoogleKey, setDailyLimit, setGoogleOn } = await import("@/app/(tabs)/settings/system/actions");
const { makeVoiceKey, removeVoiceKey } = await import("@/app/(tabs)/settings/system/actions");
const { saveBot } = await import("@/app/(tabs)/settings/system/actions");
const { addLoginTo, submitPerson } = await import("@/app/(tabs)/settings/people/actions");
const { changeOwnMail } = await import("@/app/(tabs)/settings/security/actions");
const { rightsLogin, mailLogin, endTwoStepFor, endDeviceOf, labelLogin, switchLogin, newPassword, renameLogin, untilLogin, removeLogin } = await import("@/app/(tabs)/settings/logins/actions");

const form = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
};

const ID = "0190a0a0-0000-7000-8000-000000000001";
const CALLS = [
  ["setRecipient", () => setRecipient(null, form({ alert: "fileStuck", who: "driver", on: "1", was: "0" }))],
  ["saveLimits", () => saveLimits(null, form({ decisionDays: "30", completionDays: "", noPaymentDays: "", leadMinutes: "" }))],
  ["saveMascotLogins", () => saveMascotLogins(null, form({ shown: "u1:0", login: "u1" }))],
  ["saveBot", () => saveBot(null, form({ remove: "1", was: "none" }))],
  ["makeVoiceKey", () => makeVoiceKey("none")],
  ["removeVoiceKey", () => removeVoiceKey(null, form({ was: "none" }))],
  ["checkBot", () => checkBot()],
  ["checkGoogleKeys", () => checkGoogleKeys()],
  ["saveGoogleKey", () => saveGoogleKey(null, form({ which: "server", remove: "1", was: "none" }))],
  ["setGoogleOn", () => setGoogleOn(null, form({ on: "0", was: "1" }))],
  ["setDailyLimit", () => setDailyLimit(null, form({ limit: "10", was: "" }))],
  ["saveContact", () => saveContact(null, form({ contact: "X", was: "" }))],
  ["saveMonths", () => saveMonths(null, form({ months: "12", was: "" }))],
  ["findPerson", async () => (await findPerson(null, form({ who: "Somebody" })))?.result],
  ["labelLogin", () => labelLogin(null, form({ id: "u2", label: "executive", was: "pa" }))],
  ["addLoginTo", () => addLoginTo(null, form({ id: ID, username: "x_one", password: "long-enough-pw", label: "pa" }))],
  // Adding a person is everybody's; with a login it is the Global Admin's.
  ["submitPerson with a login", () => submitPerson(null, form({ name: "X", login: "1", username: "x_one", password: "long-enough-pw", label: "pa" }))],
  ["untilLogin", () => untilLogin(null, form({ id: "u2", loginUntil: "", was: "" }))],
  ["removeLogin", () => removeLogin(null, form({ id: "u2", back: "1" }))],
  ["switchLogin", () => switchLogin(null, form({ id: "u2", on: "0" }))],
  ["newPassword", () => newPassword(null, form({ id: "u2", password: "long-enough-pw" }))],
  ["rightsLogin", () => rightsLogin(null, form({ id: "u2", addsLogins: "1", addsMember: "1" }))],
  ["mailLogin", () => mailLogin(null, form({ id: "u2", username: "x@example.com", was: "x_one" }))],
  ["endTwoStepFor", () => endTwoStepFor(null, form({ id: "u2" }))],
  ["endDeviceOf", () => endDeviceOf(null, form({ id: "u2", session: "s1" }))],
  ["changeOwnMail", () => changeOwnMail(null, form({ username: "x@example.com", was: "office", password: "long-enough-pw" }))],
  ["renameLogin", () => renameLogin(null, form({ id: "u2", name: "Y", was: "X" }))],
] as const;

beforeEach(() => {
  state.writes = 0;
  state.users.clear();
  state.users.set("ga", { id: "ga", name: "GA", username: "ga", role: "superadmin", active: true, locale: "en" });
  state.users.set("u1", { id: "u1", name: "Office", username: "office", role: "office", active: true, locale: "en" });
  state.users.set("off", { id: "off", name: "Off", username: "off", role: "superadmin", active: false, locale: "en" });
});

describe("Global Admin actions", () => {
  for (const [name, call] of CALLS) {
    it(`${name}: an office login is refused before anything is written`, async () => {
      state.session = { user: { id: "u1" } };
      expect(await call()).toEqual({ ok: false, say: "notAllowed" });
      expect(state.writes).toBe(0);
    });

    it(`${name}: nobody signed in is refused`, async () => {
      state.session = null;
      expect(await call()).toEqual({ ok: false, say: "sessionEnded" });
      expect(state.writes).toBe(0);
    });

    it(`${name}: a switched-off Global Admin is refused`, async () => {
      state.session = { user: { id: "off" } };
      expect(await call()).toEqual({ ok: false, say: "sessionEnded" });
      expect(state.writes).toBe(0);
    });
  }

  it("the Global Admin gets past the check (and reaches the database)", async () => {
    state.session = { user: { id: "ga" } };
    expect(await setRecipient(null, form({ alert: "fileStuck", who: "driver", on: "1", was: "0" }))).toEqual({ ok: false, say: "failed" });
    expect(state.writes).toBe(1);
  });
});
