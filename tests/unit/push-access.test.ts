import { describe, expect, it, vi } from "vitest";

// Phone alerts (web push) must stop when a person's access is reset or no longer allowed,
// exactly like Telegram (security review, 17 Dec 2026).

const calls: { model: string; op: string; args: unknown }[] = [];
const notices: unknown[] = [];
function model(name: string, answers: Record<string, unknown> = {}) {
  return new Proxy(
    {},
    {
      get: (_t, op: string) => async (args: unknown) => {
        calls.push({ model: name, op, args });
        if (op in answers) return answers[op];
        return op === "findMany" ? [] : { count: 0 };
      },
    },
  );
}
const prisma = {
  notification: {
    findMany: async () => notices,
    updateMany: async (args: unknown) => {
      calls.push({ model: "notification", op: "updateMany", args });
      return { count: 1 };
    },
    update: async (args: unknown) => {
      calls.push({ model: "notification", op: "update", args });
      return {};
    },
  },
  pushSubscription: model("pushSubscription"),
};

vi.mock("server-only", () => ({}));
vi.mock("@/lib/db", () => ({ prisma }));
vi.mock("@/lib/audit", () => ({ audit: async () => undefined }));
vi.mock("@/server/system-settings", () => ({
  getSetting: async (key: string) => {
    calls.push({ model: "setting", op: "get", args: key });
    return null;
  },
  getSecret: async () => null,
  getTwoFactorPolicy: async () => "staff",
}));
vi.mock("@/server/maps-link", () => ({ guardedLookup: () => undefined }));
vi.mock("@/server/telegram/outbox", () => ({ appUrl: async () => "https://example.test" }));

const { dropTelegramLink } = await import("@/server/telegram/links");
const { runPushAlerts } = await import("@/server/push");

describe("phone alerts follow the person's access", () => {
  it("a reset of access removes the person's phone alert browsers", async () => {
    calls.length = 0;
    const tx = {
      telegramLinkCode: model("telegramLinkCode"),
      telegramLinkRequest: model("telegramLinkRequest"),
      telegramLink: model("telegramLink"),
      driverTelegramLink: model("driverTelegramLink"),
      pushSubscription: model("pushSubscription"),
    };
    await dropTelegramLink("user-1", "password changed", "user-1", tx as never);
    expect(calls).toContainEqual({ model: "pushSubscription", op: "deleteMany", args: { where: { userId: "user-1" } } });
  });

  it("only one chat removed (access not reset): the phone alerts stay", async () => {
    calls.length = 0;
    const tx = {
      telegramLinkCode: model("telegramLinkCode"),
      telegramLinkRequest: model("telegramLinkRequest"),
      telegramLink: model("telegramLink"),
      driverTelegramLink: model("driverTelegramLink"),
      pushSubscription: model("pushSubscription"),
    };
    await dropTelegramLink("user-1", "unlinked", "user-1", tx as never, false);
    expect(calls.filter((c) => c.model === "pushSubscription")).toEqual([]);
  });

  it("a PA who must use two-step verification and has not turned it on gets no phone alert", async () => {
    calls.length = 0;
    const now = new Date("2026-12-17T06:00:00Z");
    notices.length = 0;
    notices.push({
      id: "n1",
      userId: "user-1",
      severity: "critical",
      title: "Clash",
      href: "/",
      createdAt: new Date(now.getTime() - 60_000),
      user: { role: "pa", banned: false, twoFactorEnabled: false, alertPreference: null, pushBrowsers: [{ id: "b1", sealed: "x", createdAt: new Date(now.getTime() - 3600_000) }] },
    });
    const sent = await runPushAlerts(now);
    expect(sent).toBe(0);
    // Not sent and not tried again; the office keys are never even read.
    expect(calls.some((c) => c.model === "setting")).toBe(false);
    expect(calls).toContainEqual({ model: "notification", op: "updateMany", args: { where: { id: { in: ["n1"] } }, data: { pushAttempts: 5 } } });
  });
});
