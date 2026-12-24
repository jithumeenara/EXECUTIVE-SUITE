// Runs a migration file twice inside one BEGIN … ROLLBACK on the local test database (a copy).
// Nothing is kept. Usage: node .claude/skills/create-migration/dry-run.mjs <migration.sql>
import { readFileSync } from "node:fs";
import pg from "pg";
import { e2eEnv } from "../../../scripts/e2e-env.mjs";

const file = process.argv[2];
if (!file) throw new Error("Give the path of a migration.sql file");
const sql = readFileSync(file, "utf8");
const code = sql.replace(/\/\*[\s\S]*?\*\//g, "").replace(/--.*$/gm, "");
// A COMMIT in the file would end the dry run's transaction and keep the changes.
if (/^\s*(commit|rollback|end|abort)\s*(work|transaction)?\s*;/im.test(code.replace(/\$\$[\s\S]*?\$\$/g, ""))) throw new Error("The file ends a transaction itself: the dry run would not be undone");
if (/\bdrop\s+(table|column|schema|database)\b|\bdelete\s+from\b|^\s*truncate\b/im.test(code)) throw new Error("The file has a destructive statement (DROP, TRUNCATE or DELETE)");

const db = new pg.Client({ connectionString: e2eEnv().DATABASE_MIGRATE_URL });
await db.connect();
try {
  await db.query("BEGIN");
  await db.query("SET LOCAL lock_timeout = '5s'");
  for (const run of [1, 2]) {
    await db.query(sql);
    console.log(`Run ${run}: passed`);
  }
} catch (e) {
  console.error(`FAILED: ${e.message}`);
  process.exitCode = 1;
} finally {
  await db.query("ROLLBACK").catch(() => {});
  await db.end();
  console.log("Rolled back: nothing was kept.");
}
