import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
// No database: every name is unknown, so only the in-memory counts are used.
vi.mock("@/lib/db", () => ({ prisma: { user: { findUnique: async () => null } } }));
vi.mock("@/server/audit", () => ({ appAudit: async () => {} }));
const { clientAddress, lockedUntil, recordFailedSignIn, LOCKOUT_THRESHOLD } = await import("@/server/sign-in-guard");

const h = (ip: string) => new Headers({ "x-real-ip": ip });

describe("the address that counts", () => {
  it("IPv4 as it is; IPv6 by its /64; an IPv4 inside IPv6 as IPv4", () => {
    expect(clientAddress(h("203.0.113.7"))).toBe("203.0.113.7");
    expect(clientAddress(h("2001:db8:aa:bb:1:2:3:4"))).toBe("2001:db8:aa:bb::/64");
    expect(clientAddress(h("2001:0db8:00aa:00bb:ffff::9"))).toBe("2001:db8:aa:bb::/64");
    expect(clientAddress(h("2001:db8::1"))).toBe("2001:db8:0:0::/64");
    expect(clientAddress(h("::ffff:198.51.100.2"))).toBe("198.51.100.2");
    expect(clientAddress(new Headers({ "x-forwarded-for": "1.2.3.4" }))).toBe("");
  });
});

describe("a running lock", () => {
  it("is never forgotten to make room, however many other tries come", async () => {
    for (let i = 0; i < LOCKOUT_THRESHOLD; i++) await recordFailedSignIn("victim_name", "10.0.0.1");
    expect(await lockedUntil("victim_name", "10.0.0.1")).not.toBeNull();
    for (let i = 0; i < 5200; i++) await recordFailedSignIn(`flood_${i}`, `10.1.${i >> 8}.${i & 255}`);
    expect(await lockedUntil("victim_name", "10.0.0.1")).not.toBeNull();
  });
});
