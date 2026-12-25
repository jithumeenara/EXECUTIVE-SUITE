-- Phase 6: the member's photo on the profile (REBUILD.md 14) and the documents of a work (an order,
-- an estimate, site photos; REBUILD.md 6.5). Adds three empty columns to "member" and one new table;
-- nothing existing is changed or removed. A work is never deleted (only taken off), so its files
-- are kept with RESTRICT. Safe to run twice.

ALTER TABLE "member" ADD COLUMN IF NOT EXISTS "photoKey" TEXT;
ALTER TABLE "member" ADD COLUMN IF NOT EXISTS "photoType" TEXT;
ALTER TABLE "member" ADD COLUMN IF NOT EXISTS "photoAt" TIMESTAMP(3);

CREATE TABLE IF NOT EXISTS "work_files" (
    "id" UUID NOT NULL,
    "workId" UUID NOT NULL,
    "fileName" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "sha256" TEXT NOT NULL,
    "storageKey" TEXT NOT NULL,
    "uploadedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "work_files_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "work_files_storageKey_key" ON "work_files"("storageKey");
CREATE INDEX IF NOT EXISTS "work_files_workId_idx" ON "work_files"("workId");

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_files_workId_fkey') THEN
    ALTER TABLE "work_files" ADD CONSTRAINT "work_files_workId_fkey" FOREIGN KEY ("workId") REFERENCES "works"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_files_check') THEN
    ALTER TABLE "work_files" ADD CONSTRAINT "work_files_check" CHECK ("sizeBytes" > 0 AND "contentType" IN ('image/jpeg', 'image/png', 'application/pdf'));
  END IF;
END $$;

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'member_photo_check') THEN
    ALTER TABLE "member" ADD CONSTRAINT "member_photo_check" CHECK (("photoKey" IS NULL) = ("photoType" IS NULL) AND ("photoType" IS NULL OR "photoType" IN ('image/jpeg', 'image/png')));
  END IF;
END $$;
