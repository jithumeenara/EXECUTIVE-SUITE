import { randomBytes, randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { hashPassword } from "better-auth/crypto";
import pg from "pg";
import { E2E_DB } from "../../scripts/e2e-env.mjs";

// Test logins, in the e2e database only: a Global Admin and two office logins. Made when missing;
// each run gives them fresh random passwords (kept in .dev/e2e-logins.json, never in git).
// Nothing is deleted.
export const LOGINS = {
  ga: { username: "e2e_admin", name: "E2E Admin", role: "superadmin" },
  one: { username: "e2e_one", name: "E2E Office One", role: "office" },
  two: { username: "e2e_two", name: "E2E Office Two", role: "office" },
} as const;

export default async function globalSetup() {
  const url = process.env.DATABASE_URL ?? "";
  if (new URL(url).pathname !== `/${E2E_DB}`) throw new Error("The e2e set-up runs only against the e2e database");
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  const out: Record<string, { username: string; password: string }> = {};
  try {
    // A new run starts with a fresh sign-in count (5 tries a minute per address); an update, nothing removed.
    await db.query(`UPDATE "rateLimit" SET "count" = 0 WHERE "key" LIKE $1`, ["%/sign-in/username"]);
    for (const [key, l] of Object.entries(LOGINS)) {
      const password = randomBytes(18).toString("base64url");
      const hash = await hashPassword(password);
      const found = await db.query<{ id: string }>(`SELECT "id" FROM "user" WHERE "username" = $1`, [l.username]);
      let id = found.rows[0]?.id;
      if (!id) {
        id = randomUUID();
        await db.query(`INSERT INTO "user" ("id","name","email","username","displayUsername","role","updatedAt") VALUES ($1,$2,$3,$4,$4,$5,now())`, [id, l.name, `${l.username}@office.invalid`, l.username, l.role]);
        await db.query(`INSERT INTO "account" ("id","accountId","providerId","userId","password","updatedAt") VALUES ($1,$2,'credential',$2,$3,now())`, [randomUUID(), id, hash]);
      } else {
        await db.query(`UPDATE "account" SET "password" = $1, "updatedAt" = now() WHERE "userId" = $2 AND "providerId" = 'credential'`, [hash, id]);
        await db.query(`UPDATE "user" SET "active" = true, "switchedOffAt" = NULL, "failedSignIns" = 0, "lockedUntil" = NULL, "name" = $2 WHERE "id" = $1`, [id, l.name]);
      }
      // The tests walk the day (Today); the dashboard has its own test (phase23), which chooses it.
      await db.query(`UPDATE "user" SET "homeView" = 'today' WHERE "id" = $1`, [id]);
      out[key] = { username: l.username, password };
    }
  } finally {
    await db.end();
  }
  mkdirSync(join(process.cwd(), ".dev"), { recursive: true });
  writeFileSync(join(process.cwd(), ".dev", "e2e-logins.json"), JSON.stringify(out, null, 2));
}
