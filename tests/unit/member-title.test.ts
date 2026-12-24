import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { houseOf } from "@/lib/term";

// Owner, 24 Dec (DECISIONS.md 12): "MP" or "MLA" is never shown. The app says "Member of
// Parliament" or "Member of Legislative Assembly", after the post chosen in Settings.

const SHORT = /\bM\.?\s?P\b|\bM\.?L\.?A\b|എം\.?\s?പി|എം\.?\s?എൽ\.?\s?എ/;

function texts(tree: unknown, path = ""): [string, string][] {
  if (typeof tree === "string") return [[path, tree]];
  if (Array.isArray(tree)) return tree.flatMap((v, i) => texts(v, `${path}.${i}`));
  return Object.entries(tree as object).flatMap(([k, v]) => texts(v, path ? `${path}.${k}` : k));
}

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? files(p) : /\.tsx$/.test(name) ? [p] : [];
  });
}

describe("the member's title", () => {
  it("follows the post: parliament for Lok Sabha and Rajya Sabha, assembly for the state", () => {
    expect(houseOf("MLA")).toBe("assembly");
    expect(houseOf("LS")).toBe("parliament");
    expect(houseOf("RS")).toBe("parliament");
    expect(en.member.titles.assembly).toBe("Member of Legislative Assembly");
    expect(en.member.titles.parliament).toBe("Member of Parliament");
  });

  it("is never shortened to MP or MLA in either language", () => {
    for (const [key, text] of [...texts(en), ...texts(ml)]) expect(text, key).not.toMatch(SHORT);
  });

  it("is not written as MP or MLA in any screen's own text", () => {
    for (const file of files(join(process.cwd(), "src"))) {
      // Text between tags, and title/alt/label strings. Codes such as post === "MLA" are allowed.
      const shown = readFileSync(file, "utf8").match(/[>}][^<>{}();="]*</g) ?? [];
      for (const s of shown) expect(s, file).not.toMatch(SHORT);
    }
  });
});
