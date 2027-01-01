import { describe, expect, it } from "vitest";
import { elbowOf } from "@/components/mascot/rig";

const far = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);
const s = { x: 153, y: 266 };

describe("the mascot's arm", () => {
  it("keeps both bones as long as they are, wherever the hand goes", () => {
    for (let x = 40; x <= 260; x += 20)
      for (let y = 180; y <= 360; y += 20) {
        const { e, w } = elbowOf(s, { x, y }, 1, "l");
        expect(far(s, e)).toBeCloseTo(60, 3);
        expect(far(e, w)).toBeCloseTo(60, 3);
      }
  });
  it("never tears: a hand too far away stays at the end of the arm", () => {
    const { w } = elbowOf(s, { x: -400, y: 0 }, -1, "l");
    expect(far(s, w)).toBeLessThan(120);
  });
  it("bends to the other side for the other arm", () => {
    expect(elbowOf(s, { x: 153, y: 340 }, 1, "l").e.x).toBeLessThan(153);
    expect(elbowOf(s, { x: 153, y: 340 }, 1, "r").e.x).toBeGreaterThan(153);
  });
});
