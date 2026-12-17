#!/usr/bin/env node
// The end-to-end test database (see scripts/e2e-env.mjs).
//
//   node scripts/e2e-db.mjs create    copy the development database into executive_suite_e2e
//                                     (schema, grants, demo logins and data), replacing it if present
//   node scripts/e2e-db.mjs <cmd...>  run a command with the test database's environment,
//                                     e.g. `node scripts/e2e-db.mjs npx prisma migrate deploy`
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { E2E_DB, assertLocal, devUrls, e2eEnv } from "./e2e-env.mjs";

function pgBin(name) {
  const exe = process.platform === "win32" ? `${name}.exe` : name;
  const c = [process.env.PG_BIN && `${process.env.PG_BIN}/${exe}`, process.platform === "win32" && `C:\\Program Files\\PostgreSQL\\18\\bin\\${exe}`].filter(Boolean);
  return c.find((p) => existsSync(p)) ?? name;
}

/** PostgreSQL tools run directly (no shell); other commands (npx …) through the shell on Windows. */
function run(cmd, args, env = {}, shell = false) {
  const r = spawnSync(cmd, args, { stdio: "inherit", env: { ...process.env, ...env }, shell });
  if (r.status !== 0) process.exit(r.status ?? 1);
}

const [cmd, ...rest] = process.argv.slice(2);
if (cmd === "create") {
  // Local only: this drops and recreates a database.
  const owner = assertLocal(devUrls().owner);
  if (owner.pathname === `/${E2E_DB}`) throw new Error("The development database must not be the e2e database");
  const env = { PGPASSWORD: decodeURIComponent(owner.password) };
  const conn = ["-h", owner.hostname, "-p", owner.port || "5432", "-U", decodeURIComponent(owner.username)];
  run(pgBin("psql"), [...conn, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-c", `DROP DATABASE IF EXISTS ${E2E_DB} WITH (FORCE)`], env);
  run(pgBin("psql"), [...conn, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-c", `CREATE DATABASE ${E2E_DB} OWNER ${decodeURIComponent(owner.username)}`], env);
  const dump = spawnSync(pgBin("pg_dump"), [...conn, "-d", owner.pathname.slice(1), "--no-owner"], { env: { ...process.env, ...env }, maxBuffer: 1 << 30 });
  if (dump.status !== 0) {
    process.stderr.write(dump.stderr);
    process.exit(1);
  }
  const load = spawnSync(pgBin("psql"), [...conn, "-d", E2E_DB, "-v", "ON_ERROR_STOP=1", "-q"], { input: dump.stdout, env: { ...process.env, ...env }, stdio: ["pipe", "inherit", "inherit"], maxBuffer: 1 << 30 });
  if (load.status !== 0) process.exit(1);
  // The copy starts clean: no real settings or secrets (bot token, email, maps key), sessions or Telegram chats.
  run(pgBin("psql"), [...conn, "-d", E2E_DB, "-v", "ON_ERROR_STOP=1", "-q", "-c", "TRUNCATE system_settings, session, telegram_links, telegram_link_codes, telegram_link_requests, driver_telegram_links"], env);
  console.log(`Created ${E2E_DB} from the development database.`);
} else if (cmd) {
  run(cmd, rest, e2eEnv(), process.platform === "win32");
} else {
  console.log("Usage: node scripts/e2e-db.mjs create | <command...>");
}
