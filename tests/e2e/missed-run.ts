// Runs the worker's "missed wedding or function" job once at a chosen time. Works only on the e2e database.
//   tsx --conditions=react-server tests/e2e/missed-run.ts <ISO time>
import { E2E_DB, assertLocal } from "../../scripts/e2e-env.mjs";

async function main() {
  if (assertLocal(process.env.DATABASE_URL ?? "").pathname !== `/${E2E_DB}`) throw new Error("Only the e2e database");
  const { runMissedFunctions } = await import("@/server/missed-functions");
  const { prisma } = await import("@/lib/db");
  const made = await runMissedFunctions(new Date(process.argv[2]));
  await prisma.$disconnect();
  console.log(`RESULT ${JSON.stringify({ made })}`);
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
