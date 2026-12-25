// DRAFT (belongs in the repo as scripts/first-admin.mjs; not added there yet).
// Makes the very first Global Admin ("superadmin") login on a new server:
//   node scripts/first-admin.mjs <user name> "<Full name>"        (see deploy/first-admin.sh)
// Needs DATABASE_MIGRATE_URL (the owner role). The password is asked for on the terminal, twice,
// without showing it. It refuses if any Global Admin already exists, so it can never add a second.
// Same rules as src/server/accounts.ts createLogin: user name 3 to 30 of a-z 0-9 . _, password 10
// to 128 characters, the password hashed with Better Auth's own hashPassword, email made from the
// user name, one audit entry (the breached-password check is not run: it needs the internet and
// the owner chooses the password by hand).
import { randomUUID } from "node:crypto";
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";

const url = process.env.DATABASE_MIGRATE_URL;
const username = (process.argv[2] ?? "").trim().toLowerCase();
const name = (process.argv[3] ?? "").trim().replace(/\s+/g, " ").slice(0, 120);
const fail = (m) => {
  console.error("STOPPED: " + m);
  process.exit(1);
};
if (!url) fail("DATABASE_MIGRATE_URL is not set (run this through executive-suite-first-admin)");
if (!/^[a-z0-9._]{3,30}$/.test(username)) fail("user name: 3 to 30 of a-z, 0-9, dot or underscore");
if (!name) fail("give the full name");
if (!process.stdin.isTTY) fail("run this in a terminal: the password is typed, not piped");

function ask(question) {
  let muted = false;
  const out = new Writable({
    write(chunk, _enc, cb) {
      if (!muted) process.stdout.write(chunk);
      cb();
    },
  });
  const rl = createInterface({ input: process.stdin, output: out, terminal: true });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      process.stdout.write("\n");
      resolve(answer);
    });
    muted = true;
  });
}

const pw = await ask("Password (10 to 128 characters): ");
if (pw.length < 10 || pw.length > 128) fail("the password must be 10 to 128 characters");
if ((await ask("Again: ")) !== pw) fail("the two passwords differ");

const hash = await hashPassword(pw);
const id = randomUUID();
const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("BEGIN");
  await client.query("LOCK TABLE \"user\" IN SHARE ROW EXCLUSIVE MODE");
  const have = await client.query("SELECT 1 FROM \"user\" WHERE role = 'superadmin' LIMIT 1");
  if (have.rowCount) throw new Error("a Global Admin already exists. Nothing was changed.");
  const ins = await client.query(
    `INSERT INTO "user" ("id","name","email","username","displayUsername","role","updatedAt")
     VALUES ($1,$2,$3,$4,$4,'superadmin',now()) ON CONFLICT DO NOTHING`,
    [id, name, `${username}@office.invalid`, username],
  );
  if (!ins.rowCount) throw new Error("that user name is taken. Nothing was changed.");
  await client.query(
    `INSERT INTO "account" ("id","accountId","providerId","userId","password","updatedAt") VALUES ($1,$2,'credential',$2,$3,now())`,
    [randomUUID(), id, hash],
  );
  await client.query(
    `INSERT INTO "audit_logs" ("id","actorKind","actorName","channel","action","entityType","entityId","summary","after")
     VALUES (gen_random_uuid(),'app',NULL,'system','login.create','user',$1,$2,$3)`,
    [id, `First Global Admin made on the server: ${name} (${username})`, JSON.stringify({ name, username, role: "superadmin" })],
  );
  await client.query("COMMIT");
  console.log(`Done. Sign in at the site as "${username}".`);
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  fail(err instanceof Error ? err.message : String(err));
} finally {
  await client.end();
}
