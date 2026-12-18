import { describe, expect, it } from "vitest";
import { BackupStatus, healthLines, type HealthInput } from "@/lib/server-health";

const now = new Date("2026-12-17T06:00:00Z");
const ago = (h: number) => new Date(now.getTime() - h * 3600_000).toISOString();
const good = (h: number) => ({ ok: true, at: ago(h), lastGood: ago(h) });
const read = (x: object) => BackupStatus.parse(x);
const base: HealthInput = { backup: read({ night: good(9), base: good(50), changes: good(0.05), drill: good(300) }), certificateEnds: new Date("2027-02-01T00:00:00Z"), queue: { waiting: 0, oldest: null }, disk: { freeBytes: 40, totalBytes: 80 } };
const state = (x: Partial<HealthInput>) => Object.fromEntries(healthLines({ ...base, ...x }, now).map((l) => [l.id, l.state]));

describe("the server's health", () => {
  it("all well", () => {
    expect(state({})).toEqual({ backup: "ok", changes: "ok", drill: "ok", certificate: "ok", queue: "ok", disk: "ok" });
  });
  it("a missed night, a failed backup, or none at all", () => {
    expect(state({ backup: read({ night: good(27), changes: good(0.1), drill: good(1) }) }).backup).toBe("bad");
    const failed = healthLines({ ...base, backup: read({ night: { ok: false, at: ago(1), lastGood: ago(25), error: "no space left" } }) }, now);
    expect(failed[0]).toMatchObject({ state: "bad", at: new Date(ago(25)), detail: "no space left" });
    expect(failed[1].state).toBe("bad");
    expect(state({ backup: read({}) })).toMatchObject({ backup: "bad", changes: "bad", drill: "bad" });
    // Development: not set up is not an alarm, and not a tick either.
    expect(state({ backup: null })).toMatchObject({ backup: "off", changes: "off", drill: "off" });
  });
  it("a drill too long ago, a certificate that ends, a full disk, messages that do not go out", () => {
    expect(state({ backup: read({ night: good(1), changes: good(0.1), drill: good(41 * 24) }) }).drill).toBe("bad");
    expect(state({ certificateEnds: new Date("2026-12-30T00:00:00Z") }).certificate).toBe("bad");
    expect(state({ certificateEnds: new Date("2026-12-01T00:00:00Z") }).certificate).toBe("bad");
    expect(state({ certificateEnds: null }).certificate).toBe("off");
    expect(state({ disk: { freeBytes: 7, totalBytes: 100 } }).disk).toBe("bad");
    expect(state({ queue: { waiting: 3, oldest: new Date(ago(0.1)) } }).queue).toBe("ok");
    expect(state({ queue: { waiting: 3, oldest: new Date(ago(0.5)) } }).queue).toBe("bad");
  });
});
