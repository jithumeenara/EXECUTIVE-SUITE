import { beforeEach, describe, expect, it, vi } from "vitest";

// Who is in charge of a home or an office is the Global Admin's choice (owner, 30 Dec 2026): posted by
// any other login, on the person's page or on the office's, it is not passed on and changes nothing.

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect: vi.fn() }));

const state = vi.hoisted(() => ({ role: "office", people: [] as Record<string, unknown>[], bases: [] as Record<string, unknown>[] }));
vi.mock("@/lib/authz", () => ({ authorize: async () => ({ id: "u", name: "U", username: "u", role: state.role, locale: "en" }), actorOf: () => ({}) }));
vi.mock("@/lib/db", () => ({ prisma: {} }));
vi.mock("@/server/guarded", () => ({ guarded: (run: () => unknown) => run(), guardedCars: (run: () => unknown) => run() }));
vi.mock("@/server/people", () => ({ savePerson: async (_: unknown, input: Record<string, unknown>) => (state.people.push(input), { ok: true }), addPersonLogin: vi.fn(), deletePerson: vi.fn(), saveVehicle: vi.fn(), switchPerson: vi.fn(), switchVehicle: vi.fn() }));
vi.mock("@/server/telegram/links", () => ({ dropLink: vi.fn() }));
vi.mock("@/server/vehicle-papers", () => ({ removePaper: vi.fn(), savePaper: vi.fn() }));
vi.mock("@/server/bases", () => ({ saveBase: async (_: unknown, input: Record<string, unknown>) => (state.bases.push(input), { ok: true }), endBase: vi.fn() }));
vi.mock("@/server/stays", () => ({}));
vi.mock("@/server/places", () => ({ readPlace: vi.fn() }));

const { submitPerson } = await import("@/app/(tabs)/settings/people/actions");
const { submitBase } = await import("@/app/(tabs)/stay-actions");

const ID = "0190a0a0-0000-7000-8000-000000000001";
const form = (v: Record<string, string>) => {
  const f = new FormData();
  for (const [k, x] of Object.entries(v)) f.set(k, x);
  return f;
};
const person = async () => (await submitPerson(null, form({ id: ID, name: "Anu", version: "1", inChargeAsked: "1", inCharge: ID })), state.people.at(-1)!);
const base = async (v: Record<string, string> = { inCharge: ID }) => (await submitBase(null, form({ id: ID, version: "1", kind: "office", label: "Delhi", place: "x", placeWas: "x", ...v })), state.bases.at(-1)!);

beforeEach(() => {
  state.people = [];
  state.bases = [];
});

describe("who is in charge of an office", () => {
  it("an Admin or a PA: nothing is passed on, from either page", async () => {
    state.role = "office";
    expect((await person()).inCharge).toBeUndefined();
    expect((await base()).inChargeId).toBeUndefined();
  });
  it("the Global Admin: passed on, and only when the form asked", async () => {
    state.role = "superadmin";
    expect((await person()).inCharge).toEqual([ID]);
    expect((await base()).inChargeId).toBe(ID);
    expect((await base({ inCharge: "" })).inChargeId).toBeNull();
    expect((await base({})).inChargeId).toBeUndefined();
  });
});
