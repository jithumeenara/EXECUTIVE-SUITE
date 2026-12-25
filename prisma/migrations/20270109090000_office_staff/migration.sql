-- At which of the homes and offices somebody works, and who answers the phone there: one main contact
-- for each (owner, 25 Dec 2026). Nobody has one yet. Safe to run twice.
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "baseId" UUID;
ALTER TABLE "people" ADD COLUMN IF NOT EXISTS "mainContact" BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS "people_one_main_contact" ON "people" ("baseId") WHERE "mainContact";
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'people_baseId_fkey') THEN
    ALTER TABLE "people" ADD CONSTRAINT "people_baseId_fkey" FOREIGN KEY ("baseId") REFERENCES "member_bases" ("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
