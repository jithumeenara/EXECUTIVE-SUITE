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
const { saveLimits } = await import("@/app/(tabs)/settings/alerts/actions");
const { saveBot } = await import("@/app/(tabs)/settings/system/actions");
const { addLogin, labelLogin, switchLogin, newPassword, renameLogin } = await import("@/app/(tabs)/settings/logins/actions");

const form = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
};

const CALLS = [
  ["setRecipient", () => setRecipient(null, form({ alert: "fileStuck", who: "driver", on: "1", was: "0" }))],
  ["saveLimits", () => saveLimits(null, form({ decisionDays: "30", completionDays: "", noPaymentDays: "", leadMinutes: "" }))],
  ["saveBot", () => saveBot(null, form({ remove: "1", was: "none" }))],
  ["labelLogin", () => labelLogin(null, form({ id: "u2", label: "executive", was: "pa" }))],
  ["addLogin", () => addLogin(null, form({ name: "X", username: "x_one", password: "long-enough-pw" }))],
  ["switchLogin", () => switchLogin(null, form({ id: "u2", on: "0" }))],
  ["newPassword", () => newPassword(null, form({ id: "u2", password: "long-enough-pw" }))],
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
