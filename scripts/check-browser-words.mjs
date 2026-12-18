// Fails when the files sent to every browser name the Global Administrator (rules: src/lib/hidden-admin.ts).
// Run after a build: node scripts/check-browser-words.mjs [.next-build]
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(process.argv[2] ?? ".next", "static");
// Words a person reads. Code names (a field called handOverNote) are not words on a screen.
const FORBIDDEN = [/Global Admin/i, /ഗ്ലോബൽ/, /Hand over your role/i];
const hits = [];
const walk = (dir) => {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path);
    else if (/\.(js|css|json|html|txt)$/.test(name)) {
      const text = readFileSync(path, "utf8");
      for (const word of FORBIDDEN) if (word.test(text)) hits.push(`${path}: ${word}`);
    }
  }
};
walk(root);
if (hits.length) {
  console.error(`The browser files name the Global Administrator:\n${hits.join("\n")}`);
  process.exit(1);
}
console.log(`Browser files checked under ${root}: no word about the Global Administrator.`);
