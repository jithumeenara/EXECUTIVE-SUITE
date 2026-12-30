-- A fund that was deleted after being used keeps its row for the old works, but its name can be used again
-- (owner, 30 Dec 2026): the name is unique only among the funds that are still on the list.
-- Safe to run twice.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname = current_schema() AND indexname = 'funds_name_lower_key' AND indexdef LIKE '%removedAt%') THEN
    DROP INDEX IF EXISTS "funds_name_lower_key";
    CREATE UNIQUE INDEX "funds_name_lower_key" ON "funds" (lower("name")) WHERE "removedAt" IS NULL;
  END IF;
END $$;
