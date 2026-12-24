#!/usr/bin/env node
// Looks for secrets in the files git would publish. Prints file:line and the rule, never the value.
//   node scripts/secret-scan.mjs            the staged files (before a commit)
//   node scripts/secret-scan.mjs --all      every file in git (CI)
// A line that is meant to look like one (an example in a test) ends with "secret-scan: example".
import { spawnSync } from "node:child_process";

const RULES = {
  "private key": /-----BEGIN [A-Z ]*PRIVATE KEY/,
  "aws key": /\bAKIA(?!IOSFODNN7EXAMPLE)[0-9A-Z]{16}\b/,
  "google key": /\bAIza[0-9A-Za-z_-]{35}\b/,
  "github token": /\b(gh[pousr]_[A-Za-z0-9]{30,}|github_pat_\w{40,})/,
  "telegram token": /\b\d{8,10}:[A-Za-z0-9_-]{35}\b/,
  "ai key": /\bsk-[A-Za-z0-9_-]{20,}/,
  "slack token": /\bxox[abprs]-[\w-]{10,}/,
  "signed token": /\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\./,
  "password in an address": /\b[a-z]+:\/\/[^\s:/@$`{]+:[^\s@/$`{]{6,}@(?!localhost|127\.0\.0\.1)/,
};
const git = (args) => {
  const r = spawnSync("git", args, { maxBuffer: 1 << 28 });
  if (r.status !== 0) throw new Error(r.stderr.toString());
  return r.stdout;
};
const all = process.argv.includes("--all");
const files = git(all ? ["ls-files", "-z"] : ["diff", "--cached", "--name-only", "--diff-filter=d", "-z"]).toString("utf8").split("\0").filter(Boolean);
let hits = 0;
for (const f of files) {
  if (/(^|\/)\.env($|\.)/.test(f) && !f.endsWith(".env.example")) {
    console.log(`${f}: an environment file must never be in git`);
    hits++;
    continue;
  }
  const bytes = git(["show", `:${f}`]);
  if (bytes.subarray(0, 8000).includes(0)) continue;
  bytes.toString("utf8").split(/\r?\n/).forEach((line, i) => {
    if (line.includes("secret-scan: example")) return;
    for (const [rule, pattern] of Object.entries(RULES)) {
      if (!pattern.test(line)) continue;
      console.log(`${f}:${i + 1}: ${rule}`);
      hits++;
    }
  });
}
console.log(`${files.length} files, ${hits} hits`);
process.exit(hits > 0 ? 1 : 0);
