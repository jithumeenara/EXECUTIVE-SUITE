-- One person in charge of each home or office (owner, 26 Dec 2026): chosen on the office's page or on
-- the person's, and one person may have several. Filled once from "main contact there", which allowed
-- only the office somebody works in; that column stays, unused. Safe to run twice.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_schema = current_schema() AND table_name = 'member_bases' AND column_name = 'inChargeId') THEN
    ALTER TABLE "member_bases" ADD COLUMN "inChargeId" UUID;
    EXECUTE 'UPDATE "member_bases" b SET "inChargeId" = p."id" FROM "people" p WHERE p."baseId" = b."id" AND p."mainContact" AND p."deletedAt" IS NULL AND b."endedAt" IS NULL';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_bases_inChargeId_fkey') THEN
    ALTER TABLE "member_bases" ADD CONSTRAINT "member_bases_inChargeId_fkey" FOREIGN KEY ("inChargeId") REFERENCES "people"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
CREATE INDEX IF NOT EXISTS "member_bases_inChargeId_idx" ON "member_bases" ("inChargeId");
