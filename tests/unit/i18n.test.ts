import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { clock12, dayPart, fmt } from "@/i18n/format";

type Tree = { [k: string]: string | readonly string[] | Tree };

function leaves(tree: Tree, path = ""): Map<string, string | readonly string[]> {
  const out = new Map<string, string | readonly string[]>();
  for (const [k, v] of Object.entries(tree)) {
    const p = path ? `${path}.${k}` : k;
    if (typeof v === "string" || Array.isArray(v)) out.set(p, v as string | readonly string[]);
    else for (const [a, b] of leaves(v as Tree, p)) out.set(a, b);
  }
  return out;
}

const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("dictionaries", () => {
  const E = leaves(en as unknown as Tree);
  const M = leaves(ml as unknown as Tree);

  it("have the same keys", () => {
    expect([...M.keys()].sort()).toEqual([...E.keys()].sort());
  });

  it("have no empty words, and lists of the same length", () => {
    for (const [k, v] of M) {
      const e = E.get(k)!;
      if (Array.isArray(v)) {
        expect(v.length, k).toBe((e as readonly string[]).length);
        for (const w of v) expect(w.trim(), k).not.toBe("");
      } else expect((v as string).trim(), k).not.toBe("");
    }
  });

  it("keep the same {places} in both languages", () => {
    for (const [k, v] of E) if (typeof v === "string") expect(holes(M.get(k) as string), k).toEqual(holes(v));
  });
});

describe("word helpers", () => {
  it("fills places and leaves unknown ones", () => {
    expect(fmt("{n} left, {x}", { n: 3 })).toBe("3 left, {x}");
  });
  it("shows a 12-hour clock", () => {
    expect(clock12("00:05")).toBe("12:05");
    expect(clock12("07:30")).toBe("7:30");
    expect(clock12("18:00")).toBe("6:00");
  });
  it("names the part of the day as the prototypes do", () => {
    expect(dayPart("11:59")).toBe("morning");
    expect(dayPart("12:00")).toBe("noon");
    expect(dayPart("16:00")).toBe("evening");
    expect(dayPart("19:00")).toBe("night");
  });
});
