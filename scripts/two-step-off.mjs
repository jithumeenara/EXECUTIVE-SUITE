// The way back in when the Global Admin's phone and spare codes are both lost. On the server only:
//   node scripts/two-step-off.mjs <user name>          (deploy/two-step-off.sh)
// Turns two-step sign-in off for that login, ends every session of it and writes the history. The
// password stays as it is: change it after signing in. Needs DATABASE_MIGRATE_URL.
import pg from "pg";

const url = process.env.DATABASE_MIGRATE_URL;
const username = (process.argv[2] ?? "").trim().toLowerCase();
const fail = (m) => {
  console.error("STOPPED: " + m);
  process.exit(1);
};
if (!url) fail("DATABASE_MIGRATE_URL is not set");
if (!username) fail("give the user name");

const client = new pg.Client({ connectionString: url });
await client.connect();
try {
  await client.query("BEGIN");
  const { rows } = await client.query(`SELECT "id", "name", "twoFactorEnabled" FROM "user" WHERE "username" = $1 FOR UPDATE`, [username]);
  if (!rows.length) throw new Error("no login has that user name. Nothing was changed.");
  if (!rows[0].twoFactorEnabled) throw new Error("two-step sign-in is not on for that login. Nothing was changed.");
  await client.query(`DELETE FROM "two_factor" WHERE "userId" = $1`, [rows[0].id]);
  await client.query(`UPDATE "user" SET "twoFactorEnabled" = false, "updatedAt" = now() AT TIME ZONE 'UTC' WHERE "id" = $1`, [rows[0].id]);
  await client.query(`DELETE FROM "session" WHERE "userId" = $1`, [rows[0].id]);
  await client.query(
    `INSERT INTO "audit_logs" ("id","actorKind","channel","action","entityType","entityId","summary") VALUES (gen_random_uuid(),'app','system','two_step.off','user',$1,$2)`,
    [rows[0].id, `${rows[0].name}: two-step sign-in turned off on the server; signed out everywhere`],
  );
  await client.query("COMMIT");
  console.log("Done. Sign in with the password, change it, and set two-step sign-in up again.");
} catch (err) {
  await client.query("ROLLBACK").catch(() => {});
  fail(err instanceof Error ? err.message : String(err));
} finally {
  await client.end();
}
