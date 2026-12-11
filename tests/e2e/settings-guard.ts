import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import pg from "pg";
import { demoLogin, envValue } from "./helpers";

// Some tests change System configuration (a fake Telegram bot, reminder times, organisation name).
// They must never leave those changes behind or wipe what an administrator saved for real:
// before the run the system_settings table is copied to .dev/ (values stay encrypted). After the
// run, only the settings the tests changed are put back: rows written during the run by the demo
// Global Admin the tests sign in as. A setting someone else saved during the run is kept.
// If a run was killed, the next run first puts back what that run changed.

const SNAPSHOT = join(process.cwd(), ".dev", "e2e-system-settings.json");

type Row = { key: string; value: string; secret: boolean; updatedById: string | null; updatedAt: string };

async function withDb<T>(fn: (db: pg.Client) => Promise<T>): Promise<T> {
  const db = new pg.Client({ connectionString: envValue("DATABASE_URL") });
  await db.connect();
  try {
    return await fn(db);
  } finally {
    await db.end();
  }
}

type Snapshot = { takenAt: string; actorId: string | null; rows: Row[] };

async function restore(snap: Snapshot) {
  if (!snap.actorId) return;
  await withDb(async (db) => {
    await db.query("BEGIN");
    try {
      // Rows the tests' account wrote since the copy was taken.
      const touched = (await db.query(`SELECT key FROM system_settings WHERE "updatedById" = $1 AND "updatedAt" >= $2::timestamp`, [snap.actorId, snap.takenAt])).rows.map((r) => r.key as string);
      // Rows that existed before but are gone now: removed during the run (by a test, if the audit says so).
      const now = new Set((await db.query(`SELECT key FROM system_settings`)).rows.map((r) => r.key as string));
      const text = (await db.query(`SELECT summary FROM audit_logs WHERE "actorId" = $1 AND action = 'setting.update' AND "createdAt" >= $2::timestamp`, [snap.actorId, snap.takenAt])).rows
        .map((r) => r.summary as string)
        .join(" ");
      const keys = new Set(touched);
      for (const r of snap.rows) if (!now.has(r.key) && text.includes(`${r.key} (removed)`)) keys.add(r.key);
      for (const key of keys) {
        await db.query(`DELETE FROM system_settings WHERE key = $1`, [key]);
        const before = snap.rows.find((r) => r.key === key);
        if (before) await db.query(`INSERT INTO system_settings (key, value, secret, "updatedById", "updatedAt") VALUES ($1, $2, $3, $4, $5::timestamp)`, [before.key, before.value, before.secret, before.updatedById, before.updatedAt]);
      }
      await db.query("COMMIT");
    } catch (err) {
      await db.query("ROLLBACK");
      throw err;
    }
  });
}

export async function saveSystemSettings() {
  // The last run did not finish: put back what it changed first.
  if (existsSync(SNAPSHOT)) await restore(JSON.parse(readFileSync(SNAPSHOT, "utf8")) as Snapshot);
  const snap = await withDb(async (db) => {
    // Times as text, so they come back unchanged (no time zone conversion).
    const takenAt = (await db.query(`SELECT (now() AT TIME ZONE 'UTC')::text AS t`)).rows[0].t as string;
    const actor = (await db.query(`SELECT id FROM "user" WHERE email = $1`, [demoLogin("superadmin").email])).rows[0]?.id ?? null;
    const rows = (await db.query(`SELECT key, value, secret, "updatedById", "updatedAt"::text AS "updatedAt" FROM system_settings`)).rows as Row[];
    return { takenAt, actorId: actor, rows } satisfies Snapshot;
  });
  mkdirSync(dirname(SNAPSHOT), { recursive: true });
  writeFileSync(SNAPSHOT, JSON.stringify(snap), { mode: 0o600 });
}

export async function restoreSystemSettings() {
  if (!existsSync(SNAPSHOT)) return;
  await restore(JSON.parse(readFileSync(SNAPSHOT, "utf8")) as Snapshot);
  rmSync(SNAPSHOT);
}
