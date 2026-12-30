import { beforeEach, describe, expect, it, vi } from "vitest";

// The office leader is the Global Admin's choice (owner, 27 Dec 2026): a posted leader field from any
// other login is not passed on, so it changes nothing.

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const state = vi.hoisted(() => ({ role: "office", saved: [] as Record<string, unknown>[] }));
vi.mock("@/lib/authz", () => ({ authorize: async () => ({ id: "u", name: "U", username: "u", role: state.role, locale: "en" }), actorOf: () => ({}) }));
vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/server/guarded", () => ({ guarded: (run: () => unknown) => run(), guardedCars: (run: () => unknown) => run() }));
vi.mock("@/server/people", () => ({ savePerson: async (_: unknown, input: Record<string, unknown>) => (state.saved.push(input), { ok: true }), addPersonLogin: vi.fn(), deletePerson: vi.fn(), saveVehicle: vi.fn(), switchPerson: vi.fn(), switchVehicle: vi.fn() }));
vi.mock("@/server/telegram/links", () => ({ dropLink: vi.fn() }));
vi.mock("@/server/vehicle-papers", () => ({ removePaper: vi.fn(), savePaper: vi.fn() }));

const { submitPerson } = await import("@/app/(tabs)/settings/people/actions");

const ID = "0190a0a0-0000-7000-8000-000000000001";
const post = async (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries({ id: ID, name: "Anu", version: "1", ...v })) f.set(k, x);
  await submitPerson(null, f);
  return state.saved.at(-1)!;
};

beforeEach(() => {
  state.saved = [];
});

describe("the office leader field", () => {
  it("an Admin or a PA: not passed on, whatever was posted", async () => {
    state.role = "office";
    for (const sent of [{ leaderAsked: "1", leader: "1", leaderReplace: ID }, { leaderAsked: "1" }, { leader: "1" }] as Record<string, string>[]) expect((await post(sent)).leader).toBeUndefined();
  });
  it("the Global Admin: passed on, and only when the form asked", async () => {
    state.role = "superadmin";
    expect((await post({ leaderAsked: "1", leader: "1" })).leader).toBe(true);
    expect((await post({ leaderAsked: "1" })).leader).toBe(false);
    expect((await post({})).leader).toBeUndefined();
  });
  it("the member tick is anybody's who edits people", async () => {
    state.role = "office";
    expect((await post({ memberAsked: "1", isMember: "1" })).isMember).toBe(true);
    expect((await post({})).isMember).toBeUndefined();
  });
});
