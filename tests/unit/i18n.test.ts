import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { fmt, isLocale } from "@/i18n";

type Tree = { [k: string]: string | Tree };

function leaves(tree: Tree, prefix = ""): [string, string][] {
  return Object.entries(tree).flatMap(([k, v]) => (typeof v === "string" ? [[`${prefix}${k}`, v] as [string, string]] : leaves(v, `${prefix}${k}.`)));
}
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe("dictionaries", () => {
  const e = new Map(leaves(en as unknown as Tree));
  const m = new Map(leaves(ml as unknown as Tree));

  it("Malayalam has exactly the English keys", () => {
    expect([...m.keys()].sort()).toEqual([...e.keys()].sort());
  });

  it("no word is empty, and both languages use the same {placeholders}", () => {
    for (const [key, text] of e) {
      expect(text.trim(), key).not.toBe("");
      expect(m.get(key)?.trim(), key).not.toBe("");
      expect(placeholders(m.get(key) ?? ""), key).toEqual(placeholders(text));
    }
  });
});

describe("fmt / isLocale", () => {
  it("fills {name} values and leaves unknown ones", () => {
    expect(fmt("Notifications, {count} unread", { count: 3 })).toBe("Notifications, 3 unread");
    expect(fmt("{a} and {b}", { a: "x" })).toBe("x and {b}");
  });
  it("knows only en and ml", () => {
    expect(isLocale("en")).toBe(true);
    expect(isLocale("ml")).toBe(true);
    expect(isLocale("fr")).toBe(false);
    expect(isLocale(undefined)).toBe(false);
  });
});
