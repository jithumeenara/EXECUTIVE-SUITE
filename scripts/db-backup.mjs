#!/usr/bin/env node
// A copy of the local development database in .dev/backups (never in git), for example before a
// migration:   npm run db:backup [-- name]
// Put it back (into an empty database) with: pg_restore --no-owner -d <database> <file>
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { assertLocal, devUrls } from "./e2e-env.mjs";

const exe = process.platform === "win32" ? "pg_dump.exe" : "pg_dump";
const known = [process.env.PG_BIN && join(process.env.PG_BIN, exe), process.platform === "win32" && `C:\\Program Files\\PostgreSQL\\18\\bin\\${exe}`].filter(Boolean);

const owner = assertLocal(devUrls().owner);
const name = (process.argv[2] ?? "backup").replace(/[^\w-]/g, "-").slice(0, 60);
const dir = join(import.meta.dirname, "..", ".dev", "backups");
mkdirSync(dir, { recursive: true });
const file = join(dir, `${new Date().toISOString().slice(0, 19).replace(/[T:]/g, "-")}-${name}.dump`);
const r = spawnSync(known.find((p) => existsSync(p)) ?? "pg_dump", ["-h", owner.hostname, "-p", owner.port || "5432", "-U", decodeURIComponent(owner.username), "-d", owner.pathname.slice(1), "-Fc", "-f", file], {
  stdio: "inherit",
  env: { ...process.env, PGPASSWORD: decodeURIComponent(owner.password) },
});
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`Saved ${file} (${Math.round(statSync(file).size / 1024)} KB)`);
