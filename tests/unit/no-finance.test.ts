import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { en } from "@/i18n/dictionaries/en";
import { ml } from "@/i18n/dictionaries/ml";
import { MORE_ITEMS, NAV } from "@/components/shell/nav-items";

// Phase 4 (REBUILD.md section 4): the old staff money (advances, expenses, balances, month closing)
// is not part of this app. The MP / MLA fund is a different thing and stays. These checks keep the
// old part from coming back by copy and paste.

const OLD_SEGMENTS = /^(finance|expenses|advances|receipts|statements)$/i;
const OLD_WORDS = /financ|advance|expense|receipt|statement|balance|my money|month clos/i;
const OLD_WORDS_ML = /ധനകാര്യ|അഡ്വാൻസ്|ബാലൻസ്/;

function folders(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const p = join(dir, name);
    return statSync(p).isDirectory() ? [p, ...folders(p)] : [];
  });
}

function words(tree: unknown, path = ""): [string, string][] {
  if (typeof tree === "string") return [[path, tree]];
  if (Array.isArray(tree)) return tree.flatMap((v, i) => words(v, `${path}.${i}`));
  return Object.entries(tree as object).flatMap(([k, v]) => [[path ? `${path}.${k}` : k, ""] as [string, string], ...words(v, path ? `${path}.${k}` : k)]);
}

describe("the old finance is gone", () => {
  it("has no page or route", () => {
    const app = join(process.cwd(), "src", "app");
    const bad = folders(app).filter((p) => p.split(/[\\/]/).some((s) => OLD_SEGMENTS.test(s)));
    expect(bad).toEqual([]);
  });

  it("is in no menu", () => {
    for (const item of [...NAV, ...MORE_ITEMS]) {
      expect(item.href, item.key).not.toMatch(/finance|expense|advance/);
      expect(item.key).not.toMatch(/finance|money/);
    }
  });

  it("has no words in either language", () => {
    for (const [key, text] of words(en)) {
      expect(key, key).not.toMatch(OLD_WORDS);
      expect(text, key).not.toMatch(OLD_WORDS);
    }
    for (const [key, text] of words(ml)) expect(text, key).not.toMatch(OLD_WORDS_ML);
  });

  it("has no table in the schema", () => {
    const schema = readFileSync(join(process.cwd(), "prisma", "schema.prisma"), "utf8");
    expect(schema).not.toMatch(/^\s*model\s+(Advance|Expense|MonthlyStatement|MonthClose|Receipt|StaffBalance)\b/m);
  });
});
