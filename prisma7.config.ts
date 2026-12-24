// Prisma 7 CLI configuration (migrations, generate, studio).
// The CLI connects as the schema owner (es_owner) through DATABASE_MIGRATE_URL.
// The running app connects as es_app through DATABASE_URL (see src/lib/db.ts).
import "dotenv/config";
import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
    seed: "tsx prisma/seed.ts",
  },
  datasource: {
    url: process.env["DATABASE_MIGRATE_URL"] ?? process.env["DATABASE_URL"],
  },
});
