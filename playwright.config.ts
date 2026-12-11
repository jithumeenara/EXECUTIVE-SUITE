import { defineConfig, devices } from "@playwright/test";
import { E2E_BASE, E2E_PORT, e2eEnv } from "./scripts/e2e-env.mjs";

// End-to-end tests (development and CI only; Playwright is not part of the app).
// They run against their OWN database (executive_suite_e2e) and their own dev server on port
// 3100, never the development data. First time: npm run db:e2e:create (copies the development
// database); after a new migration: npm run db:e2e:migrate; on a new day: npm run db:e2e:seed.
const env = e2eEnv();
// The test runner reads the database too (helpers, settings guard, cleanup): the test one.
Object.assign(process.env, { DATABASE_URL: env.DATABASE_URL, DATABASE_MIGRATE_URL: env.DATABASE_MIGRATE_URL, E2E_BASE_URL: E2E_BASE });
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "test-results",
  fullyParallel: false,
  workers: 1,
  retries: 0,
  // The dev server compiles each page on first visit, so allow time for that.
  timeout: 90_000,
  expect: { timeout: 20_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "playwright-report" }]],
  // System configuration is copied before the run and put back after it (tests/e2e/settings-guard.ts).
  globalSetup: "./tests/e2e/global-setup.ts",
  globalTeardown: "./tests/e2e/global-teardown.ts",
  use: {
    baseURL: E2E_BASE,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, dependencies: ["setup"], testIgnore: /auth\.setup\.ts/ },
  ],
  webServer: {
    command: `npx next dev --port ${E2E_PORT}`,
    url: `${E2E_BASE}/login`,
    env,
    // Always start our own server: one already on port 3100 could be using another database.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
