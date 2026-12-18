#!/usr/bin/env node
// Encrypted backups of Executive Suite: the database, the uploaded files, and every change in between
// (point in time). Needs only Node and the PostgreSQL programs, so a backup can be opened on a bare
// computer. docs/DEPLOYMENT.md explains the set-up and what to do in an emergency.
//
//   node scripts/backup/backup.mjs night                 every night: database, uploads, tidy up, off-site copy
//   node scripts/backup/backup.mjs base                  once a week: the whole server, start of "point in time"
//   node scripts/backup/backup.mjs changes               every 5 minutes: the changes since (WAL)
//   node scripts/backup/backup.mjs drill                 once a month: restores the newest backup beside the
//                                                        real database, in a server of its own, and counts
//   node scripts/backup/backup.mjs list
//   node scripts/backup/backup.mjs fetch                 gets what is missing here from the off-site store
//   node scripts/backup/backup.mjs restore <folder>      the newest night into <folder>: database.dump, uploads/
//   node scripts/backup/backup.mjs restore-to <folder> "2026-12-17 14:30"
//                                                        a database folder as it was at that minute (IST)
//
// Nothing here ever writes to, drops or stops the real database: restoring makes new files beside it.
//
// Settings (environment): BACKUP_KEY (32 bytes; keep a copy away from the server), BACKUP_DATABASE_URL
// (a role that may only read), BACKUP_DIR, UPLOAD_DIR, BACKUP_WAL_IN (where PostgreSQL puts its changes),
// BACKUP_STATUS_FILE (shown under System configuration), BACKUP_S3_* (off-site copy, optional),
// BACKUP_PG_USER (the user to run the restored server as, when this runs as root), PG_BIN.
import { spawn, spawnSync } from "node:child_process";
import { chownSync, createReadStream, createWriteStream, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { appendFile, mkdir } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, relative, resolve, sep } from "node:path";
import { Readable, Writable } from "node:stream";
import { pathToFileURL } from "node:url";
import { backupKey, decryptFrom, encryptTo } from "./crypt.mjs";
import { keepSets, readStamp, stamp } from "./keep.mjs";
import { offsite } from "./s3.mjs";
import { serverFiles } from "./server-files.mjs";

const env = process.env;
const WIN = process.platform === "win32";
const log = (...a) => console.log(new Date().toISOString(), ...a);

function pgBin(name) {
  const exe = WIN ? `${name}.exe` : name;
  const known = [env.PG_BIN && join(env.PG_BIN, exe), WIN && `C:\\Program Files\\PostgreSQL\\18\\bin\\${exe}`, `/usr/lib/postgresql/18/bin/${name}`].filter(Boolean);
  return known.find((p) => existsSync(p)) ?? name;
}
const need = (name) => {
  const v = env[name]?.trim();
  if (!v) throw new Error(`${name} is not set.`);
  return v;
};
const dir = (...parts) => {
  const d = join(resolve(need("BACKUP_DIR")), ...parts);
  mkdirSync(d, { recursive: true, mode: 0o700 });
  return d;
};
const key = () => backupKey(need("BACKUP_KEY"));
/** A connection URL as the environment the PostgreSQL programs read: the password is never in the process list. */
function pgEnv(url) {
  const u = new URL(url);
  return { ...env, PGHOST: u.searchParams.get("host") ?? u.hostname, PGPORT: u.port || "5432", PGUSER: decodeURIComponent(u.username), PGPASSWORD: decodeURIComponent(u.password), PGDATABASE: u.pathname.slice(1), PGTZ: "UTC" };
}
/** Files in a folder and below, with "/" in their names. */
function walk(root, at = root) {
  if (!existsSync(at)) return [];
  return readdirSync(at, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(root, join(at, e.name)) : e.isFile() ? [relative(root, join(at, e.name)).split(sep).join("/")] : []));
}

/** Runs a program and gives what it writes to `to` as a stream; its errors end up in ours. */
async function piped(cmd, args, options, to) {
  const p = spawn(cmd, args, { ...options, stdio: ["ignore", "pipe", "pipe"], windowsHide: true });
  let said = "";
  p.stderr.on("data", (d) => (said = (said + d).slice(-2000)));
  const ended = new Promise((ok, no) => {
    p.on("error", no);
    p.on("close", (code) => (code === 0 ? ok() : no(new Error(`${cmd.split(/[\\/]/).pop()} failed (${code}): ${said.trim()}`))));
  });
  // Written under another name until the program has also ended well: a half dump is no backup.
  const [result] = await Promise.all([to(p.stdout), ended]);
  return result;
}
function run(cmd, args, options = {}) {
  const r = spawnSync(cmd, args, { encoding: "utf8", maxBuffer: 1 << 28, windowsHide: true, ...options });
  if (r.error || r.status !== 0) throw new Error(`${cmd.split(/[\\/]/).pop()} failed: ${(r.stderr || r.error?.message || "").trim().slice(-2000)}`);
  return r.stdout;
}

const COUNTS = `SELECT table_name || E'\\t' || (xpath('/row/n/text()', query_to_xml(format('SELECT count(*) AS n FROM %I.%I', table_schema, table_name), false, true, '')))[1]::text FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY 1`;
const readCounts = (lines) => Object.fromEntries(lines.filter((l) => l.includes("\t")).map((l) => [l.split("\t")[0], Number(l.split("\t")[1])]));

/** The rows of every table and the dump, from the same moment (one exported snapshot). */
async function dumpDatabase(url, file) {
  const e = pgEnv(url);
  const p = spawn(pgBin("psql"), ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1"], { env: e, stdio: ["pipe", "pipe", "pipe"], windowsHide: true });
  let said = "";
  p.stderr.on("data", (d) => (said = (said + d).slice(-2000)));
  const lines = [];
  const reader = createInterface({ input: p.stdout });
  const ready = new Promise((ok, no) => {
    reader.on("line", (l) => (l === "ready" ? ok() : lines.push(l.trim())));
    p.on("error", no);
    p.on("close", () => no(new Error(`The database could not be read: ${said.trim()}`)));
  });
  p.stdin.write(`BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY;\nSELECT pg_export_snapshot();\n${COUNTS};\n\\echo ready\n`);
  try {
    await ready;
    const snapshot = lines.find((l) => /^[0-9A-F-]+$/i.test(l) && !l.includes("\t"));
    const size = await piped(pgBin("pg_dump"), ["-Fc", "--no-owner", "--no-privileges", `--snapshot=${snapshot}`], { env: e }, (out) => encryptTo(key(), out, file));
    return { ...size, counts: readCounts(lines) };
  } finally {
    p.stdin.end("ROLLBACK;\n\\q\n");
  }
}

const SET = /^(db|list)-(\d{4}-\d\d-\d\dT\d\d-\d\d-\d\dZ)\.esb$/;
/** Nights that are whole: the dump and its list are both there. */
function nights() {
  const names = new Set(readdirSync(dir("nights")));
  return [...names].flatMap((n) => ((m) => (m?.[1] === "list" && names.has(`db-${m[2]}.esb`) ? [m[2]] : []))(SET.exec(n))).sort();
}
async function readJson(file) {
  const parts = [];
  await decryptFrom(key(), file, new Writable({ write: (c, _, done) => (parts.push(c), done()) }));
  return JSON.parse(Buffer.concat(parts).toString("utf8"));
}
const readList = (s) => readJson(join(dir("nights"), `list-${s}.esb`));

function note(part, value) {
  const file = env.BACKUP_STATUS_FILE?.trim();
  if (!file) return;
  let all = {};
  try {
    all = JSON.parse(readFileSync(file, "utf8"));
  } catch {}
  // A failure keeps the time of the last good one.
  all[part] = value.ok ? { ...value, at: new Date().toISOString(), lastGood: new Date().toISOString() } : { ...value, at: new Date().toISOString(), lastGood: all[part]?.lastGood ?? null };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.part`, JSON.stringify(all, null, 2), { mode: 0o644 });
  renameSync(`${file}.part`, file);
}

/** The off-site store gets what it does not have, and loses what was tidied up here. */
async function copyOffsite(only = "") {
  const store = offsite(env);
  if (!store) return null;
  const root = dir();
  const here = walk(root).filter((f) => f.endsWith(".esb") && f.startsWith(only));
  const there = await store.list();
  let sent = 0;
  for (const f of here) {
    if (there.get(f) === statSync(join(root, f)).size) continue;
    await store.put(f, join(root, f));
    sent++;
  }
  // An empty or new server must never empty the store: things are removed there only while this
  // computer holds backups of its own.
  if (!only && nights().length > 0) {
    const mine = new Set(here);
    const oldest = nights()[0];
    for (const f of there.keys()) {
      const m = SET.exec(f.split("/").pop() ?? "");
      if (mine.has(f) || !f.endsWith(".esb") || (m && m[2] > oldest && nights().length < 3)) continue;
      // Refused by a retention rule of the store: it goes later.
      await store.remove(f).catch((err) => log("Kept off-site:", f, err.message));
    }
  }
  return { where: store.where, files: here.length, sent };
}

async function night() {
  const s = stamp(new Date());
  const at = dir("nights");
  const db = join(at, `db-${s}.esb`);
  const dump = await dumpDatabase(need("BACKUP_DATABASE_URL"), db);
  // Uploaded files never change (each has its own random name): each one is encrypted once.
  const uploads = resolve(need("UPLOAD_DIR"));
  const files = [];
  for (const name of walk(uploads)) {
    const to = join(dir("files"), `${name}.esb`);
    if (!existsSync(to)) {
      mkdirSync(dirname(to), { recursive: true, mode: 0o700 });
      await encryptTo(key(), createReadStream(join(uploads, name)), to);
    }
    files.push(name);
  }
  // Read back from the disk and opened: what is written down is a backup that opens.
  const parts = [];
  const check = await decryptFrom(key(), db, new Writable({ write: (c, _, done) => (parts.length === 0 && parts.push(c.subarray(0, 5)), done()) }));
  if (check.sha256 !== dump.sha256 || parts[0]?.toString() !== "PGDMP") throw new Error("The new backup could not be read back.");
  await encryptTo(key(), Readable.from([Buffer.from(JSON.stringify({ made: s, dump, files }))]), join(at, `list-${s}.esb`));

  // Tidy up: old nights by the rule, files no night needs any more, and what a stopped run left.
  const all = nights();
  const keep = keepSets(all);
  for (const n of readdirSync(at)) {
    const m = SET.exec(n);
    if (n.endsWith(".part") || (m && !keep.has(m[2]) && m[2] !== s)) rmSync(join(at, n), { force: true });
  }
  const used = new Set();
  for (const n of nights()) for (const f of (await readList(n)).files) used.add(`${f}.esb`);
  for (const f of walk(dir("files"))) if (!used.has(f)) rmSync(join(dir("files"), f), { force: true });

  const copy = await copyOffsite();
  const rows = Object.values(dump.counts).reduce((a, b) => a + b, 0);
  log(`Backup ${s}: database ${Math.ceil(dump.bytes / 1024)} KB (${rows} rows), ${files.length} file(s), ${nights().length} night(s) kept${copy ? `, ${copy.sent} sent to ${copy.where}` : ", no off-site copy"}.`);
  return { bytes: dump.bytes, rows, files: files.length, nights: nights().length, offsite: copy ? copy.where : null };
}

/** The whole server at one moment: changes after it are added by `changes`. */
async function base() {
  const s = stamp(new Date());
  const at = dir("base");
  // Through a file: on Windows the program's own output is changed on its way.
  const open = mkdtempSync(join(dir(), "open-"));
  let size;
  try {
    run(pgBin("pg_basebackup"), ["-D", open, "-Ft", "-X", "fetch", "-c", "fast", "-w"], { env: pgEnv(need("BACKUP_DATABASE_URL")) });
    size = await encryptTo(key(), createReadStream(join(open, "base.tar")), join(at, `base-${s}.esb`));
  } finally {
    rmSync(open, { recursive: true, force: true });
  }
  // Two are kept, and only the changes after the older one.
  const all = bases();
  for (const old of all.slice(0, -2)) rmSync(join(at, `base-${old}.esb`), { force: true });
  const oldest = readStamp(bases()[0]).getTime() - 24 * 3600_000;
  for (const f of readdirSync(dir("changes"))) if (statSync(join(dir("changes"), f)).mtimeMs < oldest) rmSync(join(dir("changes"), f), { force: true });
  const copy = await copyOffsite("base/");
  log(`Base ${s}: ${Math.ceil(size.bytes / 1024 / 1024)} MB${copy ? `, sent to ${copy.where}` : ""}.`);
  return { bytes: size.bytes };
}
const bases = () => readdirSync(dir("base")).flatMap((n) => /^base-(.+)\.esb$/.exec(n)?.[1] ?? []).sort();

/** PostgreSQL's finished change files (archive_command copies them to BACKUP_WAL_IN), encrypted and moved. */
async function changes() {
  const from = resolve(need("BACKUP_WAL_IN"));
  let count = 0;
  // ".part": still being copied by archive_command.
  for (const name of readdirSync(from).filter((n) => /^[0-9A-F]{8}(\.history|[0-9A-F]{16}(\.partial|\.[0-9A-F]{8}\.backup)?)$/.test(n)).sort()) {
    const to = join(dir("changes"), `${name}.esb`);
    await encryptTo(key(), createReadStream(join(from, name)), to);
    count++;
    if ((await decryptFrom(key(), to, new Writable({ write: (_c, _e, done) => done() }))).bytes !== statSync(join(from, name)).size) throw new Error(`${name} could not be read back.`);
    rmSync(join(from, name));
  }
  // PostgreSQL keeps what it could not hand over and tries again: said at once, not when the disk is full.
  const failed = run(pgBin("psql"), ["-X", "-A", "-t", "-c", "SELECT coalesce(last_failed_wal, '') FROM pg_stat_archiver WHERE last_failed_time > coalesce(last_archived_time, '-infinity')"], { env: pgEnv(need("BACKUP_DATABASE_URL")) }).trim();
  if (failed) throw new Error(`PostgreSQL cannot hand over its changes (${failed}). Is ${from} there, with space, and may PostgreSQL write to it?`);
  const copy = count > 0 ? await copyOffsite("changes/") : null;
  if (count > 0) log(`Changes: ${count} file(s)${copy ? `, sent to ${copy.where}` : ""}.`);
  return { files: count };
}

/** Everything of the off-site store that is not here (a new server after the old one is lost). */
async function fetchBack() {
  const store = offsite(env);
  if (!store) throw new Error("No off-site store is set up.");
  const root = dir();
  let got = 0;
  for (const [f, size] of await store.list()) {
    // A name from outside never leaves the backup folder.
    const to = resolve(root, f);
    if (!f.endsWith(".esb") || !to.startsWith(root + sep)) continue;
    if (existsSync(to) && statSync(to).size === size) continue;
    await mkdir(dirname(to), { recursive: true, mode: 0o700 });
    await store.get(f, to);
    got++;
  }
  log(`Got ${got} file(s) from ${store.where}.`);
}

const emptyFolder = (folder) => {
  if (!folder) throw new Error("Give a new folder to restore into.");
  const d = resolve(folder);
  if (existsSync(d) && readdirSync(d).length > 0) throw new Error(`${d} is not empty. Nothing is ever written over: give a new folder.`);
  mkdirSync(d, { recursive: true, mode: 0o700 });
  return d;
};

async function restore(folder) {
  const to = emptyFolder(folder);
  const s = nights().at(-1);
  if (!s) throw new Error("There is no backup here. Off-site? Run: backup.mjs fetch");
  const list = await readList(s);
  const dump = await decryptFrom(key(), join(dir("nights"), `db-${s}.esb`), createWriteStream(join(to, "database.dump"), { mode: 0o600 }));
  if (dump.sha256 !== list.dump.sha256) throw new Error("The database in this backup is not the one that was saved.");
  for (const f of list.files) {
    const at = join(to, "uploads", f);
    mkdirSync(dirname(at), { recursive: true, mode: 0o700 });
    await decryptFrom(key(), join(dir("files"), `${f}.esb`), createWriteStream(at, { mode: 0o600 }));
  }
  return { s, to, list };
}

/** The user to run a restored server as: PostgreSQL refuses to run as root. */
function runAs() {
  if (WIN || process.getuid() !== 0) return {};
  const user = env.BACKUP_PG_USER?.trim() || "postgres";
  return { uid: Number(run("id", ["-u", user])), gid: Number(run("id", ["-g", user])) };
}
const own = (path, who) => {
  if (who.uid === undefined) return;
  chownSync(path, who.uid, who.gid);
  if (statSync(path).isDirectory()) for (const n of readdirSync(path)) own(join(path, n), who);
};
const freePort = () =>
  new Promise((ok, no) => {
    const s = createServer().once("error", no);
    s.listen(0, "127.0.0.1", () => ((port) => s.close(() => ok(port)))(s.address().port));
  });

/** A PostgreSQL server of its own from `data`, only while `work` runs. */
async function withServer(data, who, work) {
  const port = await freePort();
  const opts = { ...who, env: { ...env, PGTZ: "UTC" }, stdio: "ignore", cwd: data };
  const start = spawnSync(pgBin("pg_ctl"), ["-D", data, "-l", join(data, "drill.log"), "-w", "-t", "300", "-o", `-p ${port} -c listen_addresses=127.0.0.1 -c archive_mode=off -c unix_socket_directories=${WIN ? "" : `'${data}'`}`, "start"], opts);
  if (start.status !== 0) throw new Error(`The restored server did not start: ${readFileSync(join(data, "drill.log"), "utf8").slice(-1500)}`);
  try {
    return await work(port);
  } finally {
    spawnSync(pgBin("pg_ctl"), ["-D", data, "-m", "immediate", "-w", "stop"], opts);
  }
}

/** The newest night in a new server of its own: opened, loaded, and every table counted. */
async function drill() {
  const began = Date.now();
  const at = mkdtempSync(join(env.BACKUP_DRILL_DIR?.trim() || tmpdir(), "es-drill-"));
  const who = runAs();
  try {
    const { s, list } = await restore(join(at, "night"));
    const data = join(at, "data");
    const password = join(at, "pw");
    writeFileSync(password, crypto.randomUUID(), { mode: 0o600 });
    own(at, who);
    run(pgBin("initdb"), ["-D", data, "-U", "drill", `--pwfile=${password}`, "--auth=scram-sha-256", "--encoding=UTF8", "--locale=C"], { ...who, cwd: at });
    const found = await withServer(data, who, async (port) => {
      const e = { ...env, PGHOST: "127.0.0.1", PGPORT: String(port), PGUSER: "drill", PGPASSWORD: readFileSync(password, "utf8"), PGDATABASE: "postgres" };
      run(pgBin("pg_restore"), ["--no-owner", "--no-privileges", "--exit-on-error", "-d", "postgres", join(at, "night", "database.dump")], { env: e, ...who, cwd: at });
      return readCounts(run(pgBin("psql"), ["-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", COUNTS], { env: e, ...who, cwd: at }).split(/\r?\n/));
    });
    const wrong = Object.entries(list.dump.counts).filter(([t, n]) => found[t] !== n);
    if (wrong.length > 0 || Object.keys(found).length !== Object.keys(list.dump.counts).length) throw new Error(`The restored database is not the same: ${wrong.map(([t, n]) => `${t} ${found[t] ?? "missing"} of ${n}`).join(", ")}`);
    const seconds = Math.round((Date.now() - began) / 1000);
    log(`Restore drill: backup ${s} opened and loaded into a new server; ${Object.keys(found).length} tables and ${list.files.length} file(s), all as saved. ${seconds} s.`);
    return { backup: s, tables: Object.keys(found).length, rows: Object.values(found).reduce((a, b) => a + b, 0), files: list.files.length, seconds };
  } finally {
    rmSync(at, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
}

/** A database folder as it was at that minute: the last base before it and the changes up to it. */
async function restoreTo(folder, when) {
  const m = /^(\d{4}-\d\d-\d\d)[ T](\d\d:\d\d(?::\d\d)?)$/.exec(when ?? "");
  const target = m && new Date(`${m[1]}T${m[2]}${m[2].length === 5 ? ":00" : ""}+05:30`);
  if (!target || Number.isNaN(target.getTime())) throw new Error('Give the moment as "YYYY-MM-DD HH:MM" (Indian time).');
  const s = bases().filter((b) => readStamp(b) < target).at(-1);
  if (!s) throw new Error("No base backup from before that moment.");
  const data = emptyFolder(folder);
  const tar = spawn("tar", ["-xf", "-", "-C", WIN ? "." : data], { cwd: data, stdio: ["pipe", "ignore", "pipe"], windowsHide: true });
  let said = "";
  tar.stderr.on("data", (d) => (said += d));
  const ended = new Promise((ok, no) => tar.on("error", no).on("close", (c) => (c === 0 ? ok() : no(new Error(`tar failed: ${said.slice(-500)}`)))));
  await Promise.all([decryptFrom(key(), join(dir("base"), `base-${s}.esb`), tar.stdin), ended]);
  const wal = join(data, "restored_changes");
  mkdirSync(wal, { mode: 0o700 });
  for (const f of readdirSync(dir("changes")).filter((n) => n.endsWith(".esb"))) await decryptFrom(key(), join(dir("changes"), f), createWriteStream(join(wal, f.slice(0, -4)), { mode: 0o600 }));
  await appendFile(join(data, "postgresql.auto.conf"), `\nrestore_command = '${WIN ? 'copy "restored_changes\\\\%f" "%p"' : 'cp "restored_changes/%f" "%p"'}'\nrecovery_target_time = '${target.toISOString().slice(0, 19).replace("T", " ")}+00'\nrecovery_target_action = 'promote'\narchive_mode = 'off'\nlisten_addresses = '${WIN ? "127.0.0.1" : ""}'\n`);
  writeFileSync(join(data, "recovery.signal"), "");
  serverFiles(data);
  const who = runAs();
  own(data, who);
  log(`The database of ${when} (from base ${s}) is ready in ${data}. Look at it on another port first, for example:\n  ${pgBin("pg_ctl")} -D "${data}" -o "-p 5499" -w start`);
  return { data };
}

function list() {
  for (const s of nights()) console.log(`night  ${s}  ${Math.ceil(statSync(join(dir("nights"), `db-${s}.esb`)).size / 1024)} KB`);
  for (const s of bases()) console.log(`base   ${s}  ${Math.ceil(statSync(join(dir("base"), `base-${s}.esb`)).size / 1024 / 1024)} MB`);
  console.log(`changes ${readdirSync(dir("changes")).length} file(s), uploads ${walk(dir("files")).length} file(s)`);
}

const jobs = { night, base, changes, drill };
export { withServer, restoreTo };

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  const [job, ...args] = process.argv.slice(2);
  try {
    if (job in jobs) note(job, { ok: true, ...(await jobs[job]()) });
    else if (job === "restore") log(`Backup ${(await restore(args[0])).s} is in ${resolve(args[0])}: database.dump (load it with pg_restore into a NEW database) and uploads/.`);
    else if (job === "restore-to") await restoreTo(args[0], args[1]);
    else if (job === "fetch") await fetchBack();
    else if (job === "list") list();
    else {
      console.log("Use: night | base | changes | drill | list | fetch | restore <folder> | restore-to <folder> \"YYYY-MM-DD HH:MM\"");
      process.exitCode = 2;
    }
  } catch (err) {
    console.error(new Date().toISOString(), `Backup job "${job}" FAILED:`, err instanceof Error ? err.message : err);
    if (job in jobs) note(job, { ok: false, error: String(err instanceof Error ? err.message : err).slice(0, 300) });
    process.exitCode = 1;
  }
}
