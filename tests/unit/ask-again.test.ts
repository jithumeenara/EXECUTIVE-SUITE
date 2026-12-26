import { describe, expect, it } from "vitest";
import { againNow, type Asked } from "@/lib/ask-again";

const T = (m: number) => new Date(Date.UTC(2027, 0, 22, 4, m));
const d = (id: string, who: Asked["who"], sent: number | null, again = 0, at: number | null = null): Asked => ({ id, who, sentAt: sent === null ? null : T(sent), askedAt: at === null ? null : T(at), askedAgain: again });
const run = (asked: Asked[], min: number, rounds = 2, toldAt: Date | null = null) => againNow({ sendFrom: T(0), toldAt, asked }, rounds, T(min));

describe("a question nobody answered", () => {
  const all = [d("m", "member", 0), d("p", "pa", 0), d("t", "trip", 0)];

  it("comes again after 15 minutes, to those on the trip only", () => {
    expect(run(all, 14)).toEqual({ ask: [], tell: false });
    expect(run(all, 15)).toEqual({ ask: ["t"], tell: false });
  });

  it("comes at most twice, then the PAs are told once", () => {
    expect(run([d("p", "pa", 0), d("t", "trip", 0, 1, 15)], 29).ask).toEqual([]);
    expect(run([d("p", "pa", 0), d("t", "trip", 0, 1, 15)], 30)).toEqual({ ask: ["t"], tell: false });
    expect(run([d("p", "pa", 0), d("t", "trip", 0, 2, 30)], 45)).toEqual({ ask: [], tell: true });
    // The PA had the question already: it comes again to them, once.
    expect(run([d("p", "pa", 0), d("t", "trip", 0, 2, 30)], 46, 2, T(45))).toEqual({ ask: ["p"], tell: false });
    expect(run([d("p", "pa", 0, 1, 46), d("t", "trip", 0, 2, 30)], 90, 2, T(45))).toEqual({ ask: [], tell: false });
    // Told only now: that was the first time they saw it.
    expect(run([d("p", "pa", 46), d("t", "trip", 0, 2, 30)], 60, 2, T(45)).ask).toEqual([]);
  });

  it("once: told after half an hour", () => {
    expect(run([d("t", "trip", 0, 1, 15)], 29, 1).tell).toBe(false);
    expect(run([d("t", "trip", 0, 1, 15)], 30, 1)).toEqual({ ask: [], tell: true });
  });

  it("nobody on the trip has Telegram: the PAs are asked again themselves, and not told of it", () => {
    expect(run([d("p", "pa", 0), d("t", "trip", null)], 15)).toEqual({ ask: ["p"], tell: false });
    expect(run([d("p", "pa", 0, 2, 30), d("t", "trip", null)], 60)).toEqual({ ask: [], tell: false });
  });

  it("reached nobody at all: the PAs are told", () => {
    expect(run([d("m", "member", 0), d("t", "trip", null)], 45)).toEqual({ ask: [], tell: true });
  });

  it("never, when switched off; and never the member", () => {
    expect(run(all, 300, 0)).toEqual({ ask: [], tell: false });
    for (const m of [15, 30, 45, 200]) expect(run(all, m).ask).not.toContain("m");
  });
});
