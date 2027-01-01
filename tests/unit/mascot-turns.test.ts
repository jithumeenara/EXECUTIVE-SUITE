import { describe, expect, it } from "vitest";
import { footAt, nextFree } from "@/components/mascot/rig";
import { ASIDE_MS, newFrom, turnOf } from "@/lib/mascot-turns";

const play = (main: number, all: number, late = false, n = 8) => [...Array(n)].map((_, i) => turnOf(i, main, all, late));

describe("when the mascot speaks (owner, 1 Jan 2027)", () => {
  it("says what matters first, each with a longer silence after it", () => {
    const t = play(3, 5);
    expect(t.slice(0, 3).map((x) => x.line)).toEqual([0, 1, 2]);
    expect(t[0]!.gap).toBeGreaterThanOrEqual(15_000);
    expect(t[1]!.gap).toBeGreaterThan(t[0]!.gap);
  });
  it("jokes only when the page stays open for minutes, and then one at a time", () => {
    const t = play(3, 5);
    expect([t[2]!.gap, t[3]!.gap]).toEqual([ASIDE_MS, ASIDE_MS]);
    expect(t.slice(3, 7).map((x) => x.line)).toEqual([3, 4, 0, 3]);
    // In the first three minutes nobody hears one.
    const before = t.slice(0, 3).reduce((s, x) => s + x.gap, 0);
    expect(before).toBeGreaterThan(180_000);
  });
  it("is silent for five minutes when there is one thing only", () => {
    expect(play(1, 1, false, 3)).toEqual([0, 1, 2].map(() => ({ line: 0, gap: 300_000 })));
    expect(turnOf(0, 0, 0, false).line).toBe(0);
  });
  it("hurries somebody who is late, and lets them be for a while", () => {
    const t = play(3, 3, true, 4);
    expect(t.map((x) => x.line)).toEqual([0, 1, 2, 0]);
    expect(t[0]!.gap).toBeLessThan(5_000);
    expect(t[2]!.gap).toBeGreaterThan(30_000);
  });
  it("says at once what is new, and nothing when nothing is", () => {
    expect(newFrom(["a", "b"], ["a", "c"])).toBe(1);
    expect(newFrom(["a", "b"], ["a"])).toBeNull();
    expect(newFrom(["a"], ["x", "a"])).toBe(0);
  });
});

describe("its free time", () => {
  it("never does the same twice", () => {
    for (const last of ["stroll", "sit", "stretch"] as const) for (let k = 0; k <= 1; k += 0.1) expect(nextFree(last, k)).not.toBe(last);
  });
  it("walks without sliding: the foot on the ground goes back evenly, the other one is in the air", () => {
    const back = [0, 0.1, 0.2, 0.3, 0.4].map((u) => footAt(u + 0.05).x - footAt(u).x);
    for (const b of back) expect(b).toBeCloseTo(back[0]!, 6);
    for (let u = 0; u < 0.5; u += 0.1) expect([footAt(u).y, footAt(u + 0.55).y < 0]).toEqual([0, true]);
    expect(footAt(0.999).x).toBeCloseTo(footAt(0).x, 0);
  });
});
