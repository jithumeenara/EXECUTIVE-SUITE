// The end-to-end tests use their OWN database (executive_suite_mp2_e2e) and their own dev server
// (port 3200, build folder .next-e2e), so test runs never touch the data people enter by hand
// in the development database, and manual testing never breaks the tests.
import { mkdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const E2E_PORT = 3200;
export const E2E_BASE = `http://localhost:${E2E_PORT}`;
export const E2E_DB = "executive_suite_mp2_e2e";

function envFile(name) {
  const line = readFileSync(join(process.cwd(), ".env"), "utf8")
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${name}=`));
  if (!line) throw new Error(`${name} is not set in .env`);
  return line.slice(name.length + 1).replace(/^["']|["']$/g, "");
}

/**
 * Refuses anything but a plain local PostgreSQL URL. `pg` also honours ?host= and similar query
 * options (which `new URL().hostname` does not show), so any query string is refused too.
 */
export function assertLocal(url) {
  const u = new URL(url);
  if (!["localhost", "127.0.0.1"].includes(u.hostname) || u.search !== "") throw new Error("The e2e scripts work only with a local database URL without options");
  return u;
}

/** The development URL with the database name swapped for the test database (local only). */
function testUrl(url) {
  const u = assertLocal(url);
  if (u.pathname === `/${E2E_DB}`) throw new Error("The development database must not be the e2e database");
  u.pathname = `/${E2E_DB}`;
  return u.toString();
}

/** Environment for the test server, the test runner and the seed/migrate scripts. */
export function e2eEnv() {
  // What the played Telegram gets and gives (tests/e2e/fake-google.mjs): no test writes to a real chat.
  const telegram = join(process.cwd(), ".dev", "telegram-e2e");
  mkdirSync(telegram, { recursive: true });
  return {
    E2E_TELEGRAM_DIR: telegram,
    DATABASE_URL: testUrl(envFile("DATABASE_URL")),
    DATABASE_MIGRATE_URL: testUrl(envFile("DATABASE_MIGRATE_URL")),
    BETTER_AUTH_URL: E2E_BASE,
    NEXT_DIST_DIR: ".next-e2e",
    // Uploaded notices and photos of the test database live apart from the development ones.
    UPLOAD_DIR: join(process.cwd(), ".dev", "uploads-e2e"),
    PORT: String(E2E_PORT),
    // Google Places and Routes are played inside the test server: no test ever calls Google.
    NODE_OPTIONS: `--import=${pathToFileURL(join(process.cwd(), "tests", "e2e", "fake-google.mjs")).href}`,
  };
}

export function devUrls() {
  return { app: envFile("DATABASE_URL"), owner: envFile("DATABASE_MIGRATE_URL") };
}
