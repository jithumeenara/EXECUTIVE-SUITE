// Makes (or gives fresh passwords to) the test logins outside a test run, for a look in the browser:
// node scripts/e2e-db.mjs npx tsx tests/e2e/make-logins.ts
import setup from "./global-setup";

void setup().then(() => console.log("Test logins ready in .dev/e2e-logins.json"));
