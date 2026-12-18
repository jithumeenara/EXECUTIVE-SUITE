// Runs the worker's job that lets go of live locations, once. Works only on the e2e database.
//   tsx --conditions=react-server tests/e2e/live-location-run.ts
import { E2E_DB, assertLocal } from "../../scripts/e2e-env.mjs";

async function main() {
  if (assertLocal(process.env.DATABASE_URL ?? "").pathname !== `/${E2E_DB}`) throw new Error("Only the e2e database");
  const { endLiveLocations } = await import("@/server/live-location");
  const { prisma } = await import("@/lib/db");
  console.log(`RESULT ${await endLiveLocations()}`);
  await prisma.$disconnect();
}
main().catch((err) => {
  console.error(err);
  process.exit(1);
});
