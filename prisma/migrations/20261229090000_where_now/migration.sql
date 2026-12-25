-- Phase 9: the Kerala / Delhi icon (REBUILD.md 9). Two small tables:
-- where_marks: "one tap corrects it": the state a person said the member is in, and when.
-- delhi_days: days marked by hand as Delhi days (a Parliament session), one row a day.
-- Whoever marked it may be deleted later; the mark stays. Nothing existing is changed.
-- Safe to run twice.

CREATE TABLE IF NOT EXISTS "where_marks" (
  "id" UUID NOT NULL,
  "state" VARCHAR(2) NOT NULL,
  "parliament" BOOLEAN NOT NULL DEFAULT false,
  "at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "byId" TEXT,
  CONSTRAINT "where_marks_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "where_marks_at_idx" ON "where_marks"("at");

CREATE TABLE IF NOT EXISTS "delhi_days" (
  "day" DATE NOT NULL,
  "byId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "delhi_days_pkey" PRIMARY KEY ("day")
);

DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'where_marks_state_check') THEN
    ALTER TABLE "where_marks" ADD CONSTRAINT "where_marks_state_check" CHECK ("state" ~ '^[A-Z]{2}$' AND (NOT "parliament" OR "state" = 'DL'));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'delhi_days_range_check') THEN
    ALTER TABLE "delhi_days" ADD CONSTRAINT "delhi_days_range_check" CHECK ("day" BETWEEN DATE '2000-01-01' AND DATE '2100-12-31');
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'where_marks_byId_fkey') THEN
    ALTER TABLE "where_marks" ADD CONSTRAINT "where_marks_byId_fkey" FOREIGN KEY ("byId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'delhi_days_byId_fkey') THEN
    ALTER TABLE "delhi_days" ADD CONSTRAINT "delhi_days_byId_fkey" FOREIGN KEY ("byId") REFERENCES "user"("id") ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
