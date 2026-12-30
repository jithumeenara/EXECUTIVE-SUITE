import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { withTitle } from "@/lib/member-title";
import { houseOf } from "@/lib/term";

// Owner, 30 Dec 2026 (DECISIONS.md 121, in place of 12): MP for Lok Sabha and Rajya Sabha, MLA for the
// Legislative Assembly, and "Executive" nowhere once the member is added.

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
    expect(en.member.titles.assembly).toBe("MLA");
    expect(en.member.titles.parliament).toBe("MP");
  });

  it("the words say MP or MLA only where the post is named or chosen", () => {
    const named = /^(member\.(titles|posts)\.|fundSet\.carryHint$)/;
    for (const [key, text] of [...texts(en), ...texts(ml)]) if (!named.test(key)) expect(text, key).not.toMatch(SHORT);
  });

  it("Executive is gone from every word once they are added, in both languages", () => {
    for (const t of [en, ml])
      for (const post of ["LS", "MLA"] as const) {
        const all = texts(withTitle(t, { post }));
        for (const [key, text] of all) expect(text.replaceAll("Executive Suite", ""), key).not.toMatch(/Executive|എക്സിക്യൂട്ടീവ|\{x\}/);
      }
    expect(withTitle(en, { post: "LS" }).people.ownStaff).toBe("MP's staff");
    expect(withTitle(ml, { post: "MLA" }).people.ownStaff).toBe("MLA-യുടെ സ്റ്റാഫ്");
    expect(withTitle(ml, { post: "RS" }).member.title).toBe("MP");
  });

  it("is not written as MP or MLA in any screen's own text", () => {
    for (const file of files(join(process.cwd(), "src"))) {
      // Text between tags, and title/alt/label strings. Codes such as post === "MLA" are allowed.
      const shown = readFileSync(file, "utf8").match(/[>}][^<>{}();="]*</g) ?? [];
      for (const s of shown) expect(s, file).not.toMatch(SHORT);
    }
  });
});
