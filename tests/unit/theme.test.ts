import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BAR_COLOUR, parseTheme } from "@/lib/theme";

// Every text and background pair the components use must be readable in both themes (WCAG AA 4.5:1).
const css = readFileSync("src/app/globals.css", "utf8");
const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--color-([a-z0-9-]+):\s*(#[0-9a-f]{6});/g)].map((m) => [m[1], m[2]]));
const light = tokens(css.slice(css.indexOf("@theme {"), css.indexOf("@media screen {")));
const darkOnly = tokens(css.slice(css.indexOf(':root[data-theme="dark"] {'), css.indexOf("@layer base {")));
const dark = { ...light, ...darkOnly };

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const PAIRS: [string, string][] = [
  ...["ink", "ink-soft", "muted", "brand-600", "brand-700", "success-600", "warning-600", "info-600"].flatMap((t): [string, string][] => [[t, "surface"], [t, "canvas"]]),
  ["ink", "brand-50"], ["muted", "brand-50"], ["brand-600", "brand-50"], ["brand-700", "brand-50"], ["brand-700", "brand-100"],
  ["ink", "success-50"], ["success-600", "success-50"], ["ink", "warning-50"], ["warning-600", "warning-50"], ["ink", "info-50"], ["info-600", "info-50"],
  ["surface", "ink"], ["surface", "ink-soft"],
];

describe("theme colours", () => {
  for (const [name, t] of [["light", light], ["dark", dark]] as const) {
    it(`${name}: text is readable on every background`, () => {
      const low = PAIRS.map(([a, b]) => ({ pair: `${a} on ${b}`, ratio: contrast(t[a], t[b]) })).filter((x) => !(x.ratio >= 4.5));
      expect(low).toEqual([]);
      for (const fill of ["fill", "fill-strong", "done"]) expect(contrast("#ffffff", t[fill])).toBeGreaterThanOrEqual(4.5);
    });
  }

  it("the dark theme gives every surface, text and status colour its own value", () => {
    const shared = Object.keys(light).filter((k) => !(k in darkOnly)).sort();
    expect(shared).toEqual(["done", "fill", "fill-strong"]);
  });

  it("the browser bar has the colour of the top bar", () => {
    expect(BAR_COLOUR).toEqual({ light: light.surface, dark: dark.surface });
  });

  it("an unknown stored value follows the device", () => {
    expect([null, "", "blue", "DARK", "system"].map(parseTheme)).toEqual(Array(5).fill("system"));
    expect([parseTheme("light"), parseTheme("dark")]).toEqual(["light", "dark"]);
  });
});
