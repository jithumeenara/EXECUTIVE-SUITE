#!/usr/bin/env node
// The end-to-end test database (see scripts/e2e-env.mjs). Nothing here drops or empties a database.
//
//   node scripts/e2e-db.mjs create    make an empty executive_suite_mp2_e2e (only if it is not there)
//                                     with the same rights as the development database, then migrate it
//   node scripts/e2e-db.mjs migrate   apply new migrations to it
//   node scripts/e2e-db.mjs <cmd...>  run a command with the test database's environment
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
  const owner = assertLocal(devUrls().owner);
  if (owner.pathname === `/${E2E_DB}`) throw new Error("The development database must not be the e2e database");
  const env = { ...process.env, PGPASSWORD: decodeURIComponent(owner.password) };
  const conn = ["-h", owner.hostname, "-p", owner.port || "5432", "-U", decodeURIComponent(owner.username)];
  const found = spawnSync(pgBin("psql"), [...conn, "-d", "postgres", "-tA", "-c", `SELECT 1 FROM pg_database WHERE datname = '${E2E_DB}'`], { env, encoding: "utf8" });
  if (found.status !== 0) {
    process.stderr.write(found.stderr);
    process.exit(1);
  }
  if (found.stdout.trim() === "1") {
    console.log(`${E2E_DB} is already there: nothing made. Use "migrate" for new migrations.`);
  } else {
    run(pgBin("psql"), [...conn, "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-c", `CREATE DATABASE ${E2E_DB} OWNER ${decodeURIComponent(owner.username)}`], env);
    run(
      pgBin("psql"),
      [
        ...conn,
        "-d",
        E2E_DB,
        "-v",
        "ON_ERROR_STOP=1",
        "-q",
        "-c",
        [
          "REVOKE ALL ON SCHEMA public FROM PUBLIC",
          "GRANT USAGE ON SCHEMA public TO es_app",
          "ALTER DEFAULT PRIVILEGES FOR ROLE es_owner IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO es_app",
          "ALTER DEFAULT PRIVILEGES FOR ROLE es_owner IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO es_app",
        ].join("; "),
      ],
      env,
    );
    console.log(`Made ${E2E_DB}.`);
  }
  // --empty: leave it without tables (for the dry run of a first migration).
  if (!rest.includes("--empty")) run("npx", ["prisma", "migrate", "deploy"], e2eEnv(), process.platform === "win32");
} else if (cmd === "migrate") {
  run("npx", ["prisma", "migrate", "deploy"], e2eEnv(), process.platform === "win32");
} else if (cmd) {
  run(cmd, rest, e2eEnv(), process.platform === "win32");
} else {
  console.log("Usage: node scripts/e2e-db.mjs create | migrate | <command...>");
}
