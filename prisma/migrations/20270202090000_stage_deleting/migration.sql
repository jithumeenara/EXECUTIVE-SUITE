-- Deleting a stage that was used (owner, 30 Dec 2026): the row stays for the old file moves, off every list,
-- and its name can be used again. Adds a column and makes the name unique only among the stages still on the list.
-- Safe to run twice.
ALTER TABLE "work_stages" ADD COLUMN IF NOT EXISTS "removedAt" TIMESTAMP(3);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'work_stages_name_lower_key' AND indexdef LIKE '%removedAt%') THEN
    DROP INDEX IF EXISTS "work_stages_name_lower_key";
    CREATE UNIQUE INDEX "work_stages_name_lower_key" ON "work_stages" (lower("name")) WHERE "removedAt" IS NULL;
  END IF;
  -- A deleted stage is never one that can be chosen, and carries none of the marks the sums count from.
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'work_stages_removed_check') THEN
    ALTER TABLE "work_stages" ADD CONSTRAINT "work_stages_removed_check" CHECK ("removedAt" IS NULL OR (NOT "active" AND "mark" IS NULL));
  END IF;
END $$;
