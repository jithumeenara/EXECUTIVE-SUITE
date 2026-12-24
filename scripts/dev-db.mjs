#!/usr/bin/env node
// Local development PostgreSQL helper for Executive Suite.
//
// It runs a separate PostgreSQL 18 cluster inside the project's .dev/ folder on
// port 5434, so any PostgreSQL server already installed on this computer
// (port 5432) is never touched.
//
//   node scripts/dev-db.mjs setup   create cluster, roles, database and .env (first time only)
//   node scripts/dev-db.mjs start   start the cluster
//   node scripts/dev-db.mjs stop    stop the cluster
//   node scripts/dev-db.mjs status  show whether it is running
//
// Roles (least privilege, see docs/SECURITY_PLAN.md):
//   es_owner  owns the schema, used only by Prisma migrations (DATABASE_MIGRATE_URL)
//   es_app    used by the running app (DATABASE_URL): read/write rows, no DDL

import { spawnSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync, openSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join, resolve } from "node:path";

const ROOT = resolve(import.meta.dirname, "..");
const DEV = join(ROOT, ".dev");
const DATA = join(DEV, "pgdata");
const LOG = join(DEV, "postgres.log");
const PORT = 5434;
const DB = "executive_suite_mp";

function pgBin(name) {
  const exe = process.platform === "win32" ? `${name}.exe` : name;
  const candidates = [
    process.env.PG_BIN && join(process.env.PG_BIN, exe),
    process.platform === "win32" && `C:\\Program Files\\PostgreSQL\\18\\bin\\${exe}`,
    "/usr/lib/postgresql/18/bin/" + name,
  ].filter(Boolean);
  for (const c of candidates) if (existsSync(c)) return c;
  return name; // fall back to PATH
}

function secret() {
  return randomBytes(24).toString("base64url");
}

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { stdio: "inherit", ...opts });
  if (r.status !== 0) {
    console.error(`\n✖ ${cmd} exited with ${r.status}`);
    process.exit(r.status ?? 1);
  }
}

function isRunning() {
  const r = spawnSync(pgBin("pg_ctl"), ["-D", DATA, "status"], { stdio: "pipe" });
  return r.status === 0;
}

function start() {
  if (!existsSync(DATA)) {
    console.error("No local cluster yet. Run: npm run db:setup");
    process.exit(1);
  }
  if (isRunning()) {
    console.log(`PostgreSQL already running on localhost:${PORT}`);
    return;
  }
  // stdio goes to a file (not a pipe) so the server never holds this terminal open.
  const out = openSync(join(DEV, "pg_ctl.out"), "a");
  const child = spawn(pgBin("pg_ctl"), ["-D", DATA, "-l", LOG, "-w", "start"], {
    stdio: ["ignore", out, out],
    detached: true,
    windowsHide: true,
  });
  child.on("exit", (code) => {
    if (code === 0) console.log(`PostgreSQL started on localhost:${PORT}`);
    else console.error(`pg_ctl start failed (code ${code}). See ${LOG}`);
    process.exit(code ?? 1);
  });
}

function stop() {
  if (!isRunning()) {
    console.log("PostgreSQL is not running");
    return;
  }
  run(pgBin("pg_ctl"), ["-D", DATA, "-m", "fast", "-w", "stop"]);
}

function psql(user, password, db, sql) {
  run(pgBin("psql"), ["-h", "localhost", "-p", String(PORT), "-U", user, "-d", db, "-v", "ON_ERROR_STOP=1", "-q", "-c", sql], {
    env: { ...process.env, PGPASSWORD: password },
  });
}

function setup() {
  mkdirSync(DEV, { recursive: true });
  const envPath = join(ROOT, ".env");
  if (existsSync(DATA)) {
    console.log("Cluster already exists in .dev/pgdata (nothing to do). Use db:start.");
    return;
  }
  const ownerPass = secret();
  const appPass = secret();
  const pwFile = join(DEV, "owner-pass.tmp");
  writeFileSync(pwFile, ownerPass);
  run(pgBin("initdb"), ["-D", DATA, "-U", "es_owner", `--pwfile=${pwFile}`, "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C"]);
  writeFileSync(pwFile, ""); // do not leave the password on disk
  writeFileSync(
    join(DATA, "postgresql.conf"),
    readFileSync(join(DATA, "postgresql.conf"), "utf8") +
      `\n# Executive Suite local development\nlisten_addresses = 'localhost'\nport = ${PORT}\ntimezone = 'UTC'\nlog_timezone = 'UTC'\n`,
  );
  const out = openSync(join(DEV, "pg_ctl.out"), "a");
  const r = spawnSync(pgBin("pg_ctl"), ["-D", DATA, "-l", LOG, "-w", "start"], { stdio: ["ignore", out, out], windowsHide: true });
  if (r.status !== 0) {
    console.error(`pg_ctl start failed. See ${LOG}`);
    process.exit(1);
  }
  createRolesAndDb(ownerPass, appPass);
  writeEnv(envPath, ownerPass, appPass);
}

// Used once for a cluster that was created by hand before this script existed.
function bootstrap() {
  const ownerPass = readFileSync(join(DEV, "pgpass.txt"), "utf8").trim();
  const appPass = secret();
  createRolesAndDb(ownerPass, appPass);
  writeEnv(join(ROOT, ".env"), ownerPass, appPass);
  writeFileSync(join(DEV, "pgpass.txt"), "");
}

function createRolesAndDb(ownerPass, appPass) {
  psql("es_owner", ownerPass, "postgres", `CREATE ROLE es_app LOGIN PASSWORD '${appPass}'`);
  psql("es_owner", ownerPass, "postgres", `CREATE DATABASE ${DB} OWNER es_owner`);
  psql(
    "es_owner",
    ownerPass,
    DB,
    [
      "REVOKE ALL ON SCHEMA public FROM PUBLIC",
      "GRANT USAGE ON SCHEMA public TO es_app",
      "ALTER DEFAULT PRIVILEGES FOR ROLE es_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO es_app",
      "ALTER DEFAULT PRIVILEGES FOR ROLE es_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO es_app",
    ].join("; "),
  );
}

function writeEnv(envPath, ownerPass, appPass) {
  if (existsSync(envPath)) {
    console.log(".env already exists: add these lines by hand if needed:");
  }
  const lines = [
    "# Local development settings. Never commit this file.",
    `DATABASE_URL="postgresql://es_app:${appPass}@localhost:${PORT}/${DB}"`,
    `DATABASE_MIGRATE_URL="postgresql://es_owner:${ownerPass}@localhost:${PORT}/${DB}"`,
    `BETTER_AUTH_SECRET="${randomBytes(32).toString("base64url")}"`,
    `BETTER_AUTH_URL="http://localhost:3002"`,
    `SETTINGS_ENCRYPTION_KEY="${randomBytes(32).toString("base64url")}"`,
    `APP_TIMEZONE="Asia/Kolkata"`,
    "",
  ].join("\n");
  if (existsSync(envPath)) console.log(lines.replace(/:[^:@]+@/g, ":****@"));
  else {
    writeFileSync(envPath, lines);
    console.log("Wrote .env with fresh random passwords and secrets.");
  }
}

const commands = { setup, start, stop, bootstrap, status: () => console.log(isRunning() ? "running" : "stopped") };
const fn = commands[process.argv[2]];
if (fn) fn();
else console.log("Usage: node scripts/dev-db.mjs setup|start|stop|status");
